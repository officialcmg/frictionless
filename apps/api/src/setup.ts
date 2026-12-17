import { createHash, timingSafeEqual } from "node:crypto";
import { ccc } from "@ckb-ccc/core";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  channelAccepted, channelChanged, channelCheck, channelEnded, GRANT, grantConfirmed, grantFailed, grantSigned, PAY_FUNDING, RECEIVE_FUNDING, setupRequest, TESTER_CHANNEL,
  type GrantLease, type Setup, type SetupState, type SetupStep,
} from "@frictionless/contracts";
import { transaction, type Pool } from "@frictionless/db";
import { HttpError, ids, notFound, parse, type RequireUser } from "./http.ts";

const DAILY_GRANTS = 40;
// Some of the day is kept for people who have actually started a test, so sign-ins alone can't use it all up.
const DAILY_SIGN_IN_GRANTS = 30;
const DAILY_CHANNELS = 60;
const CHANNEL_ATTEMPTS = 5;
// Fiber gives up on an unfinished channel after five minutes. Until then, a second one could cost us twice.
const RETRY = "interval '6 minutes'";
const client = new ccc.ClientPublicTestnet();

const digest = (value: string) => createHash("sha256").update(value).digest();
/** Our own services carry a shared token. Without one configured, nothing here is reachable. */
export function isInternal(request: FastifyRequest, token: string | undefined): boolean {
  const sent = request.headers.authorization;
  return Boolean(token && sent && timingSafeEqual(digest(sent), digest(`Bearer ${token}`)));
}

/** Saves what someone needs set up. Calls for one person take turns. */
async function saveSetup(pool: Pool, userId: string, kind: "receive" | "pay", node: string | null, address: string | null): Promise<void> {
  await transaction(pool, async (db) => {
    await db.query("select pg_advisory_xact_lock(7265004, hashtext($1))", [userId]);
    await db.query(
      // The node can't change while a channel with the last one might still be opening.
      `insert into payment_setups (user_id, kind, node_id, grant_address, grant_amount) values ($1, $2, $3, $4, $5)
       on conflict (user_id, kind) do update set node_id = excluded.node_id, channel_id = null, temporary_id = null
       where excluded.node_id is not null and case when payment_setups.channel_id is null then payment_setups.temporary_id is null
         -- A researcher who runs low can open another. The same limit on tries covers all of them.
         else payment_setups.kind = 'pay' end`,
      [userId, kind, node, address, address && GRANT.toString()]);
  });
}

/** Puts someone in line for their one test CKB grant. The address comes from the key they signed in with, never from the browser. */
export async function startGrant(pool: Pool, userId: string, identity: string, node: string | null = null): Promise<void> {
  // Someone who has already been paid, or has paid someone, has a working account.
  if (!node && (await pool.query("select 1 from invoice_attempts i join rewards r on r.id = i.reward_id where i.status = 'settled' and $1 in (r.recipient_id, r.payer_id) limit 1", [userId])).rowCount) return;
  await saveSetup(pool, userId, "receive", node, await new ccc.SignerCkbPublicKey(client, identity).getRecommendedAddress());
}

export function registerSetup(app: FastifyInstance, pool: Pool, requireUser: RequireUser, token: string | undefined, payments: string): void {
  // Only people payments are on for. Taking someone off the list stops their setup too, even halfway.
  const allowed = payments === "on" ? null : payments.split(",");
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
    await (kind === "receive" ? startGrant(pool, userId, user.identity, node) : saveSetup(pool, userId, "pay", node, null));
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
      const { rows } = await db.query("select * from payment_setups where node_id = $1 and channel_id is null and ($2::text[] is null or user_id::text = any($2)) order by grant_confirmed_at nulls last for update", [node, allowed]);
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

  /** That negotiation is over and no money moved, for example because they closed the wallet window. They can try again now. */
  app.post("/internal/channels/ended", async (request): Promise<{ ok: true }> => {
    requireInternal(request);
    const body = parse(channelEnded, request.body);
    await pool.query(`update payment_setups set temporary_id = null, channel_checked_at = now() - ${RETRY} where node_id = $1 and temporary_id = $2 and channel_id is null`, [body.node, body.temporaryId]);
    return { ok: true };
  });

  /** Our node saw this channel get funded. Whatever the person's browser says, they can't be given another. */
  app.post("/internal/channels/funded", async (request): Promise<{ ok: true }> => {
    requireInternal(request);
    const body = parse(channelChanged, request.body);
    await pool.query("update payment_setups set channel_id = temporary_id where node_id = $1 and temporary_id = $2 and channel_id is null", [body.node, body.temporaryId]);
    return { ok: true };
  });

  /** The channel closed and our share came back, so they may open a new one. */
  app.post("/internal/channels/closed", async (request): Promise<{ ok: true }> => {
    requireInternal(request);
    const body = parse(channelChanged, request.body);
    await pool.query("update payment_setups set channel_id = null, temporary_id = null where node_id = $1 and channel_id = $2", [body.node, body.temporaryId]);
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
             and (grant_tx_hash is not null or $2::text[] is null or user_id::text = any($2)) and (grant_leased_until is null or grant_leased_until < now()) and (grant_tx_hash is not null or $1 < case when node_id is null then ${DAILY_SIGN_IN_GRANTS} else ${DAILY_GRANTS} end)
           order by grant_tx_hash is null, node_id is null, created_at for update skip locked limit 1)
         returning id, grant_address as address, grant_amount::text as amount, grant_raw_tx as "rawTx", grant_tx_hash as "txHash"`,
        [today.n, allowed]);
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
