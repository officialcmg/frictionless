import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { ccc } from "@ckb-ccc/core";
import type { FastifyInstance } from "fastify";
import { migrate } from "@frictionless/db";
import { testDatabase } from "@frictionless/db/testing";
import { buildApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";

const origin = "https://frictionless.test";
const client = new ccc.ClientPublicTestnet();
const newSigner = () => new ccc.SignerCkbPrivateKey(client, randomBytes(32));

let db: Awaited<ReturnType<typeof testDatabase>>;
let app: FastifyInstance;
before(async () => {
  db = await testDatabase();
  await migrate(db.pool);
  app = buildApp({ webOrigin: origin, keywayAppId: "app_test", secureCookies: true, linkSecret: "x".repeat(32), payments: "on" }, db.pool);
});
after(async () => { await app.close(); await db.drop(); });

/** One browser with its own cookies. */
function browser() {
  const jar: Record<string, string> = {};
  return {
    jar,
    async send(method: "GET" | "POST", url: string, payload?: object, headers: Record<string, string> = { origin }) {
      const response = await app.inject({ method, url, headers, cookies: jar, ...(payload && { payload }) });
      for (const c of response.cookies) {
        if (c.value) jar[c.name] = c.value;
        else delete jar[c.name];
      }
      return response;
    },
  };
}
type Browser = ReturnType<typeof browser>;

async function signedChallenge(b: Browser, signer = newSigner()) {
  const challenge = (await b.send("POST", "/auth/challenge")).json();
  const { signature, identity, signType } = await signer.signMessage(challenge.message);
  return { challenge, body: { nonce: challenge.nonce as string, signature: { signature, identity, signType: String(signType) } } };
}
const me = async (b: Browser) => (await b.send("GET", "/me")).json().user;

test("signing in, signing back in and signing out", async () => {
  const signer = newSigner();
  const b = browser();
  assert.equal(await me(b), null);
  const { challenge, body } = await signedChallenge(b, signer);
  assert.match(challenge.message, /Site: https:\/\/frictionless\.test\nApp: app_test\nPurpose: sign-in/);
  const response = await b.send("POST", "/auth/verify", body);
  assert.equal(response.statusCode, 200);
  const user = response.json().user;
  assert.deepEqual(await me(b), user);

  const other = browser();
  assert.deepEqual((await other.send("POST", "/auth/verify", (await signedChallenge(other, signer)).body)).json().user, user);

  const stolen = browser();
  Object.assign(stolen.jar, b.jar);
  assert.deepEqual(await me(stolen), user);
  await b.send("POST", "/auth/logout");
  assert.equal(await me(b), null);
  assert.equal(await me(stolen), null, "the server must refuse the old cookie after sign-out");
  assert.deepEqual(await me(other), user, "other devices stay signed in");
});

test("session cookie and caching headers are private", async () => {
  const b = browser();
  const response = await b.send("POST", "/auth/verify", (await signedChallenge(b)).body);
  const cookie = [response.headers["set-cookie"]].flat().find((c) => c?.startsWith("__Host-fl_session="));
  for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) assert(cookie?.includes(part), part);
  assert(!cookie?.includes("Domain"));
  assert.equal(response.headers["cache-control"], "private, no-store");
});

test("a challenge works once, even when sent many times together", async () => {
  const b = browser();
  const { body } = await signedChallenge(b);
  const cookies = { ...b.jar };
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    app.inject({ method: "POST", url: "/auth/verify", headers: { origin }, cookies, payload: body })));
  assert.equal(results.filter((r) => r.statusCode === 200).length, 1);
  assert.equal(results.filter((r) => r.statusCode === 401).length, 7);
});

test("refuses a signature for different text, another account or another sign type", async () => {
  for (const change of ["text", "account", "type"] as const) {
    const b = browser();
    const signer = newSigner();
    const { challenge, body } = await signedChallenge(b, signer);
    if (change === "text") body.signature.signature = (await signer.signMessage(challenge.message + "!")).signature;
    if (change === "account") body.signature.identity = (await newSigner().signMessage("x")).identity;
    if (change === "type") body.signature.signType = "EvmPersonal";
    assert.equal((await b.send("POST", "/auth/verify", body)).statusCode, 401, change);
    assert.equal(await me(b), null);
  }
});

test("refuses an expired challenge and one from another browser", async () => {
  const b = browser();
  const expired = await signedChallenge(b);
  await db.pool.query("update auth_challenges set expires_at = now() - interval '1 second' where consumed_at is null");
  assert.equal((await b.send("POST", "/auth/verify", expired.body)).statusCode, 401);

  const attacker = browser();
  const { body } = await signedChallenge(attacker);
  assert.equal((await browser().send("POST", "/auth/verify", body)).statusCode, 401);
});

test("refuses an expired session", async () => {
  const b = browser();
  await b.send("POST", "/auth/verify", (await signedChallenge(b)).body);
  assert(await me(b));
  await db.pool.query("update sessions set expires_at = now() - interval '1 second'");
  assert.equal(await me(b), null);
});

test("refuses changes from other sites, including requests with no origin", async () => {
  for (const headers of [{ origin: "https://evil.test" }, { origin: "null" }, {}] as Record<string, string>[]) {
    for (const url of ["/auth/challenge", "/auth/verify", "/auth/logout"]) {
      assert.equal((await browser().send("POST", url, undefined, headers)).statusCode, 403);
    }
  }
});

test("bad input and unknown routes give plain errors", async () => {
  const bad = await browser().send("POST", "/auth/verify", { nonce: "x", userId: "someone-else" });
  assert.equal(bad.statusCode, 400);
  assert.equal((await browser().send("GET", "/nope")).statusCode, 404);
});

test("stores no raw tokens", async () => {
  const b = browser();
  const { body } = await signedChallenge(b);
  await b.send("POST", "/auth/verify", body);
  const { rows } = await db.pool.query("select encode(token_hash, 'escape') as t from sessions");
  assert(!rows.some((row) => row.t.includes(b.jar["__Host-fl_session"])));
});

test("configuration refuses an insecure public origin", () => {
  const env = { DATABASE_URL: "postgres://x", KEYWAY_APP_ID: "a", LINK_SECRET: "x".repeat(32) };
  assert.throws(() => readConfig({ ...env, WEB_ORIGIN: "http://frictionless.example" }), /https/);
  assert.throws(() => readConfig({ ...env, WEB_ORIGIN: "https://frictionless.example/app" }), /origin/);
  assert.equal(readConfig({ ...env, WEB_ORIGIN: "http://localhost:3000" }).secureCookies, false);
});
