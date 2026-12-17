import { createHash, randomBytes } from "node:crypto";
import cookie, { type CookieSerializeOptions } from "@fastify/cookie";
import Fastify, { LogController, type FastifyInstance, type FastifyRequest } from "fastify";
import { z } from "zod";
import { challengeMessage, nameRequest, type ChallengeResponse, type ErrorResponse, type Me } from "@frictionless/contracts";
import { transaction, type Pool } from "@frictionless/db";
import { registerAttempts } from "./attempts.ts";
import type { Config } from "./config.ts";
import { HttpError, notFound, parse } from "./http.ts";
import { registerPayments } from "./payments.ts";
import { createLimiter, tooMany, visitor } from "./limits.ts";
import { isInternal, registerSetup, startGrant } from "./setup.ts";
import { verifiedIdentity } from "./signature.ts";
import { registerStudies } from "./studies.ts";

const CHALLENGE_SECONDS = 5 * 60;
const SESSION_SECONDS = 12 * 60 * 60;

const verifyBody = z.strictObject({
  nonce: z.string().regex(/^[\w-]{43}$/),
  signature: z.strictObject({
    signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
    identity: z.string().regex(/^0x0[23][0-9a-fA-F]{64}$/),
    signType: z.string().max(32),
  }),
});

const hash = (value: string) => createHash("sha256").update(value).digest();
const token = () => randomBytes(32).toString("base64url");

export function buildApp(
  config: Pick<Config, "webOrigin" | "keywayAppId" | "secureCookies" | "linkSecret" | "payments"> & { internalToken?: string | undefined },
  pool: Pool,
  options: { logger?: boolean } = {},
): FastifyInstance {
  const app = Fastify({
    bodyLimit: 16 * 1024,
    logController: new LogController({ disableRequestLogging: true }),
    logger: options.logger ?? false,
  });

  // __Host- cookies are locked to one https host and can't be set by a subdomain.
  const prefix = config.secureCookies ? "__Host-" : "";
  const names = { session: `${prefix}fl_session`, challenge: `${prefix}fl_challenge` };
  const cookieOptions: CookieSerializeOptions = { path: "/", httpOnly: true, sameSite: "lax", secure: config.secureCookies };

  app.register(cookie);

  app.addHook("onRequest", async (request) => {
    if (request.method === "GET" || request.method === "HEAD") return;
    if (isInternal(request, config.internalToken)) return;
    if (request.headers.origin !== config.webOrigin) {
      throw new HttpError(403, "wrong_origin", "This request did not come from Frictionless.");
    }
  });

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "private, no-store");
    reply.header("x-content-type-options", "nosniff");
  });

  // Route patterns only: no addresses, query strings, cookies or bodies.
  app.addHook("onResponse", async (request, reply) => {
    request.log.info({ method: request.method, route: request.routeOptions.url ?? "unmatched", status: reply.statusCode, ms: Math.round(reply.elapsedTime) });
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    let status = 500;
    let body: ErrorResponse = { error: { code: "internal", message: "Something went wrong. Please try again." } };
    if (error instanceof HttpError) {
      status = error.status;
      body = { error: { code: error.code, message: error.message } };
    } else if (error.statusCode && error.statusCode < 500) {
      status = error.statusCode;
      body = { error: { code: "bad_request", message: "That request wasn't valid." } };
    } else {
      request.log.error({ name: error.name, message: error.message, stack: error.stack });
    }
    return reply.status(status).send(body);
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: { code: "not_found", message: "Not found." } } satisfies ErrorResponse));

  const allow = createLimiter();
  const canPay = (id: string) => config.payments === "on" || config.payments.split(",").includes(id);
  const canSetUp = (id: string) => Boolean(config.internalToken) && canPay(id);

  async function currentUser(request: FastifyRequest): Promise<Me["user"]> {
    const value = request.cookies[names.session];
    if (!value) return null;
    const { rows } = await pool.query(
      `select u.id, u.signer_identity as identity, u.display_name as name from sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now()`,
      [hash(value)],
    );
    return rows[0] ? { ...rows[0], payments: canPay(rows[0].id), setup: canSetUp(rows[0].id) } : null;
  }

  app.get("/health", async () => {
    await pool.query("select 1");
    return { ok: true };
  });

  app.get("/me", async (request): Promise<Me> => ({ user: await currentUser(request) }));

  app.post("/auth/challenge", async (request, reply): Promise<ChallengeResponse> => {
    if (!allow(`challenge:${visitor(request)}`, 120, 60)) throw tooMany();
    const nonce = token();
    const issued = new Date();
    const expiresAt = new Date(issued.getTime() + CHALLENGE_SECONDS * 1000).toISOString();
    const message = challengeMessage({
      origin: config.webOrigin, appId: config.keywayAppId, nonce, issuedAt: issued.toISOString(), expiresAt,
    });
    await pool.query("insert into auth_challenges (nonce_hash, message, expires_at) values ($1, $2, $3)", [hash(nonce), message, expiresAt]);
    // Ties the challenge to this browser, so a signature made elsewhere can't be used to sign someone in here.
    reply.setCookie(names.challenge, nonce, { ...cookieOptions, maxAge: CHALLENGE_SECONDS });
    return { nonce, message, expiresAt };
  });

  app.post("/auth/verify", async (request, reply): Promise<Me> => {
    if (!allow(`verify:${visitor(request)}`, 120, 60)) throw tooMany();
    const { nonce, signature } = parse(verifyBody, request.body, "That request wasn't valid.");
    const refused = () => new HttpError(401, "sign_in_failed", "We couldn't confirm your account. Please try again.");
    if (request.cookies[names.challenge] !== nonce) throw refused();

    // Used up before checking the signature: every challenge gets exactly one try.
    const { rows } = await pool.query(
      `update auth_challenges set consumed_at = now()
       where nonce_hash = $1 and consumed_at is null and expires_at > now() returning message`,
      [hash(nonce)],
    );
    reply.clearCookie(names.challenge, cookieOptions);
    const identity = rows[0] && await verifiedIdentity(rows[0].message, signature);
    if (!identity) throw refused();

    const sessionToken = token();
    const previous = request.cookies[names.session];
    const { id, name } = await transaction(pool, async (db) => {
      const user = await db.query(
        `insert into users (signer_identity) values ($1)
         on conflict (signer_identity) do update set signer_identity = excluded.signer_identity returning id, display_name as name`,
        [identity],
      );
      if (previous) await db.query("update sessions set revoked_at = now() where token_hash = $1 and revoked_at is null", [hash(previous)]);
      await db.query(
        "insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(secs => $3))",
        [hash(sessionToken), user.rows[0].id, SESSION_SECONDS],
      );
      return user.rows[0] as { id: string; name: string | null };
    });
    // Sent quietly, so it's there by the time they need it. Signing in never depends on it.
    if (canSetUp(id) && allow(`grant:${visitor(request)}`, 15, 86_400)) await startGrant(pool, id, identity).catch((error) => request.log.error({ name: error.name, code: error.code }, "Couldn't start a grant"));
    reply.setCookie(names.session, sessionToken, { ...cookieOptions, maxAge: SESSION_SECONDS });
    return { user: { id, identity, name, payments: canPay(id), setup: canSetUp(id) } };
  });

  app.post("/auth/logout", async (request, reply): Promise<Me> => {
    const value = request.cookies[names.session];
    if (value) await pool.query("update sessions set revoked_at = now() where token_hash = $1 and revoked_at is null", [hash(value)]);
    reply.clearCookie(names.session, cookieOptions);
    return { user: null };
  });

  async function requireUser(request: FastifyRequest): Promise<string> {
    const user = await currentUser(request);
    if (!user) throw new HttpError(401, "signed_out", "Sign in to continue.");
    // Far above what anyone does by hand. It stops one account from flooding everyone else.
    if (request.method !== "GET" && !allow(`user:${user.id}`, 120, 60)) throw tooMany();
    return user.id;
  }

  app.put("/me/name", async (request): Promise<{ name: string }> => {
    const userId = await requireUser(request);
    const { name } = parse(nameRequest, request.body);
    await pool.query("update users set display_name = $2 where id = $1", [userId, name]);
    return { name };
  });

  registerStudies(app, pool, requireUser, config.linkSecret);
  registerAttempts(app, pool, requireUser);
  const requirePayer = async (request: FastifyRequest) => {
    const id = await requireUser(request);
    if (!canPay(id)) throw new HttpError(403, "payments_off", "Payments aren't switched on yet.");
    return id;
  };
  registerPayments(app, pool, requirePayer, (request) => { if (!isInternal(request, config.internalToken)) throw notFound(); });
  registerSetup(app, pool, requirePayer, config.internalToken, config.payments);
  return app;
}
