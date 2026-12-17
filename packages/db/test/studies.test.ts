import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { claimSlot, expireHolds, migrate } from "../src/index.ts";
import { testDatabase } from "../src/testing.ts";

const CKB = 100_000_000n;
let db: Awaited<ReturnType<typeof testDatabase>>;
before(async () => { db = await testDatabase(); await migrate(db.pool); });
after(() => db.drop());

const one = async (sql: string, values: unknown[] = []) => (await db.pool.query(sql, values)).rows[0];
const hex = (bytes = 32) => `0x${randomBytes(bytes).toString("hex")}`;
const user = async (): Promise<string> => (await one("insert into users (signer_identity) values ($1) returning id", [`0x02${hex().slice(2)}`])).id;
const refuses = (work: Promise<unknown>, pattern: RegExp) => assert.rejects(work, pattern);

async function study({ slots = 5, reward = 300n, followUps = 2, followUpReward = 100n, fees = 1n } = {}) {
  const owner = await user();
  const { id } = await one("insert into studies (owner_id) values ($1) returning id", [owner]);
  const version = await one(
    `insert into study_versions (study_id, number, name, product, target_url, task, slots, reward, follow_up_reward, follow_up_limit, fee_allowance, device, minutes, experience)
     values ($1, 1, 'First payment', 'CKB Keyway', 'https://example.com', 'Try to pay', $2, $3, $4, $5, $6, 'any', 5, '') returning id, max_spend`,
    [id, slots, reward * CKB, followUpReward * CKB, followUps, fees * CKB],
  );
  await db.pool.query("update studies set status = 'open', current_version_id = $2 where id = $1", [id, version.id]);
  return { id: id as string, owner, version: version.id as string, maxSpend: version.max_spend as string };
}

async function claimed(version: string, tester: string): Promise<string> {
  const result = await claimSlot(db.pool, version, tester);
  assert(result.ok, JSON.stringify(result));
  return result.attemptId;
}
const predict = (attempt: string) => db.pool.query(
  "update attempts set status = 'working', consented_at = now(), prediction = 'It is a fee', predicted_at = now(), hold_expires_at = now() + interval '2 hours' where id = $1", [attempt]);
const submit = (attempt: string, outcome = "stopped") => db.pool.query(
  `update attempts set status = 'submitted', hold_expires_at = null, submitted_at = now(), outcome = $2,
   explanation = 'I stopped', pin_description = 'The amount', pin_x = 0.5, pin_y = 0.2 where id = $1`, [attempt, outcome]);

async function owed(amount = 300n) {
  const s = await study();
  const tester = await user();
  const attempt = await claimed(s.version, tester);
  await predict(attempt);
  await submit(attempt);
  const reward = await one("insert into rewards (attempt_id, payer_id, recipient_id, amount) values ($1, $2, $3, $4) returning id", [attempt, s.owner, tester, amount * CKB]);
  return { ...s, tester, attempt, reward: reward.id as string };
}
const invoice = (reward: string, { amount = 300n, hash = hex(), network = "testnet" } = {}) => one(
  `insert into invoice_attempts (reward_id, network, payment_hash, invoice, amount, max_fee, expires_at)
   values ($1, $2, $3, 'fibt1example', $4, 30000000, now() + interval '1 hour') returning id`, [reward, network, hash, amount * CKB]);

test("upgrades the live schema and keeps its data", async () => {
  const old = await testDatabase();
  try {
    const sql = await readFile(new URL("../migrations/001_foundation.sql", import.meta.url), "utf8");
    await old.pool.query(sql);
    await old.pool.query("create table schema_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())");
    await old.pool.query("insert into schema_migrations (name, checksum) values ('001_foundation.sql', $1)", [createHash("sha256").update(sql).digest("hex")]);
    await old.pool.query("insert into users (signer_identity) values ($1)", [`0x03${hex().slice(2)}`]);
    assert.deepEqual(await migrate(old.pool), ["002_studies.sql", "003_study_flow.sql", "004_display_names.sql", "005_report_links.sql", "006_retests.sql", "007_payment_via.sql", "008_payment_setups.sql", "009_automatic_grants.sql", "010_prepared_invoices.sql", "011_setup_safety.sql"]);
    assert.deepEqual(await migrate(old.pool), []);
    assert.equal((await old.pool.query("select 1 from users")).rowCount, 1);
  } finally { await old.drop(); }
});

test("the budget ceiling is exact, in whole shannons", async () => {
  assert.equal((await study()).maxSpend, (1701n * CKB).toString());
  // Beyond what a JavaScript number can hold exactly.
  assert.equal((await study({ slots: 100, reward: 900_000_001n, followUps: 0 })).maxSpend, ((100n * 900_000_001n + 1n) * CKB).toString());
  await refuses(study({ reward: 0n }), /check constraint/);
  await refuses(study({ followUps: 1, followUpReward: 0n }), /check constraint/);
  await refuses(study({ slots: 2, followUps: 3 }), /check constraint/);
});

test("published terms never change, and a study can't use another study's version", async () => {
  const a = await study(), b = await study();
  await refuses(db.pool.query("update study_versions set reward = 1 where id = $1", [a.version]), /cannot be changed/);
  await refuses(db.pool.query("update studies set current_version_id = $1 where id = $2", [b.version, a.id]), /foreign key/);
});

test("testers racing for the last place: exactly one gets it", async () => {
  for (let round = 0; round < 10; round++) {
    const s = await study({ slots: 3 });
    await claimed(s.version, await user());
    await claimed(s.version, await user());
    const testers = await Promise.all(Array.from({ length: 8 }, user));
    const results = await Promise.all(testers.map((t) => claimSlot(db.pool, s.version, t)));
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert(results.every((r) => r.ok || r.reason === "full"));
    assert.equal((await one("select count(*)::int as n from attempts where version_id = $1", [s.version])).n, 3);
  }
});

test("the same tester clicking repeatedly gets one place", async () => {
  const s = await study(), tester = await user();
  const ids = await Promise.all(Array.from({ length: 6 }, () => claimed(s.version, tester)));
  assert.equal(new Set(ids).size, 1);
  assert.equal((await one("select count(*)::int as n from attempts where version_id = $1", [s.version])).n, 1);
});

test("owners can't test their own study, and closed or old versions take nobody", async () => {
  const s = await study();
  assert.deepEqual(await claimSlot(db.pool, s.version, s.owner), { ok: false, reason: "own_study" });
  await db.pool.query("update studies set status = 'closed' where id = $1", [s.id]);
  assert.deepEqual(await claimSlot(db.pool, s.version, await user()), { ok: false, reason: "not_open" });
});

test("abandoned places reopen, but submitted work never expires", async () => {
  const s = await study({ slots: 2 });
  const [leaver, worker, next] = [await user(), await user(), await user()];
  const left = await claimed(s.version, leaver);
  const done = await claimed(s.version, worker);
  await predict(left);
  await predict(done);
  await submit(done);
  assert.deepEqual(await claimSlot(db.pool, s.version, next), { ok: false, reason: "full" });

  await db.pool.query("update attempts set hold_expires_at = now() - interval '1 second' where id = $1", [left]);
  await claimed(s.version, next);
  assert.deepEqual(await claimSlot(db.pool, s.version, leaver), { ok: false, reason: "full" });
  assert.equal(await expireHolds(db.pool), 0);
  assert.equal((await one("select status from attempts where id = $1", [done])).status, "submitted");
  assert.deepEqual(await claimSlot(db.pool, s.version, worker), { ok: false, reason: "already_submitted" });

  // A returning tester keeps the first prediction.
  await db.pool.query("update attempts set hold_expires_at = now() - interval '1 second' where version_id = $1 and tester_id = $2", [s.version, next]);
  assert.equal(await claimed(s.version, leaver), left);
  assert.deepEqual(await one("select status, prediction from attempts where id = $1", [left]), { status: "working", prediction: "It is a fee" });
});

test("claims and the cleanup job can run together", async () => {
  const s = await study({ slots: 20, followUps: 0 });
  for (let i = 0; i < 20; i++) await claimed(s.version, await user());
  await db.pool.query("update attempts set hold_expires_at = now() - interval '1 second' where version_id = $1", [s.version]);
  const testers = await Promise.all(Array.from({ length: 30 }, user));
  const [results] = await Promise.all([
    Promise.all(testers.map((t) => claimSlot(db.pool, s.version, t))),
    ...Array.from({ length: 6 }, () => expireHolds(db.pool)),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 20);
});

test("the first prediction and submitted evidence are permanent", async () => {
  const s = await study(), attempt = await claimed(s.version, await user());
  await refuses(submit(attempt), /check constraint/);
  await predict(attempt);
  await refuses(db.pool.query("update attempts set prediction = 'Changed' where id = $1", [attempt]), /first prediction/);
  await refuses(db.pool.query("update attempts set prediction = null, predicted_at = null where id = $1", [attempt]), /first prediction/);
  await refuses(db.pool.query("update attempts set pin_x = 1.2, pin_y = 0 where id = $1", [attempt]), /check constraint/);
  await submit(attempt, "finished");
  await refuses(db.pool.query("update attempts set explanation = 'Changed' where id = $1", [attempt]), /submitted attempt/);
});

test("one reward per piece of work, always to the person who did it", async () => {
  const o = await owed();
  const add = (attempt: string | null, followUp: string | null, recipient: string) => db.pool.query(
    "insert into rewards (attempt_id, follow_up_id, payer_id, recipient_id, amount) values ($1, $2, $3, $4, 1)", [attempt, followUp, o.owner, recipient]);
  await refuses(add(o.attempt, null, o.tester), /unique/);
  await refuses(add(null, null, o.tester), /check constraint/);
  const followUp = (await one("insert into follow_ups (attempt_id, tester_id, question, reward) values ($1, $2, 'Which words?', 1) returning id", [o.attempt, o.tester])).id;
  await refuses(add(o.attempt, followUp, o.tester), /check constraint/);
  await refuses(add(null, followUp, await user()), /foreign key/);
  await add(null, followUp, o.tester);
  await refuses(add(null, followUp, o.tester), /unique/);
  await refuses(db.pool.query("update rewards set amount = 1 where id = $1", [o.reward]), /cannot be changed/);
});

test("invoices must match the reward, and a payment hash is used once", async () => {
  const a = await owed(), b = await owed(), hash = hex();
  await refuses(invoice(a.reward, { amount: 301n }), /foreign key/);
  await refuses(invoice(a.reward, { network: "mainnet" }), /check constraint/);
  await invoice(a.reward, { hash });
  await refuses(invoice(b.reward, { hash }), /unique/);
});

test("competing invoices and sends: only one of each wins", async () => {
  const { reward } = await owed();
  const invoices = await Promise.allSettled(Array.from({ length: 6 }, () => invoice(reward)));
  const live = invoices.filter((r) => r.status === "fulfilled");
  assert.equal(live.length, 1);
  const { id } = live[0]!.value;
  const sends = await Promise.all(Array.from({ length: 6 }, () =>
    db.pool.query("update invoice_attempts set status = 'dispatched', dispatched_at = now() where id = $1 and status = 'open'", [id])));
  assert.equal(sends.filter((r) => r.rowCount === 1).length, 1);

  // While the outcome is unknown, and after it settles, no replacement is possible.
  await refuses(invoice(reward), /unique/);
  await refuses(db.pool.query("update invoice_attempts set status = 'open' where id = $1", [id]), /cannot go from dispatched to open/);
  await db.pool.query("update invoice_attempts set status = 'settled', closed_at = now() where id = $1", [id]);
  await refuses(invoice(reward), /unique/);
  await refuses(db.pool.query("update invoice_attempts set status = 'void' where id = $1", [id]), /cannot go from settled to void/);
});

test("a void invoice can be replaced, but its terms can't be edited", async () => {
  const { reward } = await owed();
  const { id } = await invoice(reward);
  await refuses(db.pool.query("update invoice_attempts set payment_hash = $2 where id = $1", [id, hex()]), /terms cannot be changed/);
  await refuses(db.pool.query("update invoice_attempts set max_fee = 99 where id = $1", [id]), /terms cannot be changed/);
  await db.pool.query("update invoice_attempts set status = 'void', closed_at = now() where id = $1", [id]);
  await invoice(reward);
});

test("receipt reports stay separate, repeatable and unedited", async () => {
  const o = await owed(), { id } = await invoice(o.reward);
  const report = (source: string, by: string | null) => db.pool.query(
    `insert into receipt_observations (invoice_attempt_id, source, status, observed_by) values ($1, $2, 'succeeded', $3)
     on conflict (invoice_attempt_id, source, status) do nothing`, [id, source, by]);
  assert.equal((await report("sender", o.owner)).rowCount, 1);
  assert.equal((await report("sender", o.owner)).rowCount, 0);
  assert.equal((await report("recipient", o.tester)).rowCount, 1);
  await refuses(report("provider", o.owner), /check constraint/);
  await refuses(db.pool.query("update receipt_observations set status = 'failed' where invoice_attempt_id = $1", [id]), /cannot be changed/);
  assert.equal((await one("select status from invoice_attempts where id = $1", [id])).status, "open", "a report alone settles nothing");
});
