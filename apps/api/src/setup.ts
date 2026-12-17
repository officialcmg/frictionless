import { createHash, timingSafeEqual } from "node:crypto";
import { ccc } from "@ckb-ccc/core";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  channelAccepted, channelCheck, GRANT, grantConfirmed, grantFailed, grantSigned, PAY_FUNDING, RECEIVE_FUNDING, setupRequest, TESTER_CHANNEL,
  type GrantLease, type Setup, type SetupState, type SetupStep,
} from "@frictionless/contracts";
import { transaction, type Pool } from "@frictionless/db";
import { HttpError, ids, notFound, parse, type RequireUser } from "./http.ts";

const DAILY_GRANTS = 40;
const DAILY_CHANNELS = 60;
const CHANNEL_ATTEMPTS = 3;
// Fiber gives up on an unfinished channel after five minutes. Until then, a second one could cost us twice.
const RETRY = "interval '6 minutes'";
const client = new ccc.ClientPublicTestnet();

const digest = (value: string) => createHash("sha256").update(value).digest();
/** Our own services carry a shared token. Without one configured, nothing here is reachable. */
export function isInternal(request: FastifyRequest, token: string | undefined): boolean {
  const sent = request.headers.authorization;
  return Boolean(token && sent && timingSafeEqual(digest(sent), digest(`Bearer ${token}`)));
}

export function registerSetup(app: FastifyInstance, pool: Pool, requireUser: RequireUser, token: string | undefined): void {
  const stateOf = `case when channel_id is not null then 'opened'
    when kind = 'receive' and grant_failed_at is not null then 'failed'
    when kind = 'receive' and grant_confirmed_at is null then 'waiting'
    when channel_attempts >= ${CHANNEL_ATTEMPTS} and channel_checked_at < now() - ${RETRY} then 'failed' else 'open' end`;

  async function setups(userId: string): Promise<Setup> {
    const { rows } = await pool.query(
      `select kind, ${stateOf} as state, case when channel_id is null and channel_checked_at > now() - ${RETRY} then channel_checked_at + ${RETRY} end as "retryAt"
       from payment_setups where user_id = $1`, [userId]);
    const find = (kind: string): SetupStep => {
      const row = rows.find((r) => r.kind === kind);
      return { state: row?.state ?? "none", retryAt: row?.retryAt?.toISOString() ?? null };
    };
    return { receive: find("receive"), pay: find("pay") };
  }

  app.get("/me/setup", async (request): Promise<Setup> => setups(await requireUser(request)));

  app.post("/me/setup", async (request): Promise<Setup> => {
    const userId = await requireUser(request);
    if (!token) throw new HttpError(409, "setup_off", "Automatic setup isn't switched on yet.");
    const { kind, node } = parse(setupRequest, request.body);
    const { rows: [user] } = await pool.query("select signer_identity as identity from users where id = $1", [userId]);
    // The address comes from the key they signed in with, never from the browser.
    const address = kind === "receive" ? await new ccc.SignerCkbPublicKey(client, user.identity).getRecommendedAddress() : null;
    await pool.query(
      `insert into payment_setups (user_id, kind, node_id, grant_address, grant_amount) values ($1, $2, $3, $4, $5)
       on conflict (user_id, kind) do update set node_id = excluded.node_id where payment_setups.channel_id is null`,
      [userId, kind, node, address, address && GRANT.toString()],
    ).catch((error: { code?: string }) => {
      if (error.code === "23505") throw new HttpError(409, "node_taken", "That wallet is already set up with another account.");
      throw error;
    });
    return setups(userId);
  });

  const requireInternal = (request: FastifyRequest) => { if (!isInternal(request, token)) throw notFound(); };

  /** Says yes at most once per attempt, and only to a node that belongs to someone we set up. */
  app.post("/internal/channels/check", async (request): Promise<{ accept: boolean; funding?: string }> => {
    requireInternal(request);
    const { node, temporaryId, fundingAmount } = parse(channelCheck, request.body);
    const amount = BigInt(fundingAmount);
    return transaction(pool, async (db) => {
      await db.query("select pg_advisory_xact_lock(7265002)");
      const { rows: [today] } = await db.query("select count(*)::int as n from payment_setups where channel_checked_at > now() - interval '1 day'");
      const { rows } = await db.query("select * from payment_setups where node_id = $1 and channel_id is null for update", [node]);
      const same = rows.find((row) => row.temporary_id === temporaryId);
      const eligible = same ?? rows.find((row) => row.kind === "receive" ? amount === TESTER_CHANNEL && row.grant_confirmed_at : amount > TESTER_CHANNEL);
      if (!eligible) return { accept: false };
      const funding = (eligible.kind === "receive" ? RECEIVE_FUNDING : PAY_FUNDING).toString();
      if (same) return { accept: true, funding };
      const { rows: [{ waiting }] } = await db.query(`select coalesce($1::timestamptz > now() - ${RETRY}, false) as waiting`, [eligible.channel_checked_at]);
      if (waiting || eligible.channel_attempts >= CHANNEL_ATTEMPTS || today.n >= DAILY_CHANNELS) return { accept: false };
      await db.query("update payment_setups set temporary_id = $2, channel_checked_at = now(), channel_attempts = channel_attempts + 1 where id = $1", [eligible.id, temporaryId]);
      return { accept: true, funding };
    });
  });

  app.post("/internal/channels/accepted", async (request): Promise<{ ok: true }> => {
    requireInternal(request);
    const body = parse(channelAccepted, request.body);
    // Only notes which negotiation this was. The wallet itself decides when the channel is ready.
    const { rowCount } = await pool.query("update payment_setups set channel_checked_at = case when channel_id is null then now() else channel_checked_at end where node_id = $1 and temporary_id = $2", [body.node, body.temporaryId]);
    if (!rowCount) throw notFound();
    return { ok: true };
  });

  /** The person's wallet shows a ready channel with our node. */
  app.post("/me/setup/opened", async (request): Promise<Setup> => {
    const userId = await requireUser(request);
    const { kind } = parse(setupRequest.pick({ kind: true }), request.body);
    await pool.query("update payment_setups set channel_id = temporary_id where user_id = $1 and kind = $2 and temporary_id is not null and channel_id is null", [userId, kind]);
    return setups(userId);
  });

  app.post("/internal/grants/lease", async (request): Promise<{ grant: GrantLease | null }> => {
    requireInternal(request);
    return transaction(pool, async (db) => {
      await db.query("select pg_advisory_xact_lock(7265003)");
      const { rows: [today] } = await db.query("select count(*)::int as n from payment_setups where grant_signed_at > now() - interval '1 day' or (grant_signed_at is null and grant_failed_at is null and grant_leased_until > now())");
      const { rows: [row] } = await db.query(
        `update payment_setups set grant_leased_until = now() + interval '2 minutes' where id = (
           select id from payment_setups where kind = 'receive' and grant_confirmed_at is null and grant_failed_at is null
             and (grant_leased_until is null or grant_leased_until < now()) and (grant_tx_hash is not null or $1)
           order by grant_tx_hash is null, created_at for update skip locked limit 1)
         returning id, grant_address as address, grant_amount::text as amount, grant_raw_tx as "rawTx", grant_tx_hash as "txHash"`,
        [today.n < DAILY_GRANTS]);
      return { grant: row ?? null };
    });
  });

  const grantStep = async (sql: string, values: unknown[]): Promise<{ ok: true }> => {
    if (!(await pool.query(sql, values)).rowCount) throw new HttpError(409, "grant_state", "That doesn't match this grant.");
    return { ok: true };
  };
  app.post("/internal/grants/:id/signed", async (request) => {
    requireInternal(request);
    const { txHash, rawTx } = parse(grantSigned, request.body);
    return grantStep(
      `update payment_setups set grant_tx_hash = $2, grant_raw_tx = $3, grant_signed_at = coalesce(grant_signed_at, now())
       where id = $1 and kind = 'receive' and grant_failed_at is null and ((grant_tx_hash = $2 and grant_raw_tx = $3) or (grant_tx_hash is null
         and (select count(*) from payment_setups where grant_signed_at > now() - interval '1 day') < ${DAILY_GRANTS}))`, [ids(request, "id").id, txHash, rawTx]);
  });
  app.post("/internal/grants/:id/confirmed", async (request) => {
    requireInternal(request);
    return grantStep("update payment_setups set grant_confirmed_at = coalesce(grant_confirmed_at, now()) where id = $1 and grant_tx_hash = $2", [ids(request, "id").id, parse(grantConfirmed, request.body).txHash]);
  });
  app.post("/internal/grants/:id/failed", async (request) => {
    requireInternal(request);
    return grantStep("update payment_setups set grant_failed_at = now(), grant_error = $2 where id = $1 and kind = 'receive' and grant_tx_hash is null", [ids(request, "id").id, parse(grantFailed, request.body).reason]);
  });
}
