import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { claimJob, completeJob, enqueueJob, failJob, isMigrated, migrate } from "../src/index.ts";
import { testDatabase } from "../src/testing.ts";

let db: Awaited<ReturnType<typeof testDatabase>>;
before(async () => { db = await testDatabase(); });
after(() => db.drop());
beforeEach(async () => { await migrate(db.pool); await db.pool.query("truncate jobs"); });

test("concurrent migrations on an empty database apply once", async () => {
  const fresh = await testDatabase();
  try {
    const runs = await Promise.all([migrate(fresh.pool), migrate(fresh.pool), migrate(fresh.pool)]);
    assert.deepEqual(runs.flat(), ["001_foundation.sql", "002_studies.sql", "003_study_flow.sql", "004_display_names.sql", "005_report_links.sql", "006_retests.sql", "007_payment_via.sql", "008_payment_setups.sql", "009_automatic_grants.sql", "010_prepared_invoices.sql", "011_setup_safety.sql"]);
    await fresh.pool.query("update schema_migrations set checksum = 'edited'");
    await assert.rejects(migrate(fresh.pool), /changed after it was applied/);
  } finally { await fresh.drop(); }
});

test("a worker can tell whether the database is ready for it", async () => {
  const fresh = await testDatabase();
  try {
    assert.equal(await isMigrated(fresh.pool), false);
    await migrate(fresh.pool);
    assert.equal(await isMigrated(fresh.pool), true);
    await fresh.pool.query("delete from schema_migrations where name like '011%'");
    assert.equal(await isMigrated(fresh.pool), false);
  } finally { await fresh.drop(); }
});

test("two workers never hold the same job", async () => {
  for (let i = 0; i < 5; i++) await enqueueJob(db.pool, { kind: "x" });
  const claimed = await Promise.all(Array.from({ length: 10 }, () => claimJob(db.pool)));
  const ids = claimed.filter((job) => job !== undefined).map((job) => job.id);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
});

test("an expired lease moves the job and locks out the first worker", async () => {
  await enqueueJob(db.pool, { kind: "x" });
  const first = await claimJob(db.pool);
  assert(first);
  assert.equal(await claimJob(db.pool), undefined);
  await db.pool.query("update jobs set leased_until = now() - interval '1 second'");
  const second = await claimJob(db.pool);
  assert.equal(second?.id, first.id);
  assert.equal(second.attempts, 2);
  assert.equal(await completeJob(db.pool, first), false);
  assert.equal(await completeJob(db.pool, second), true);
  assert.equal(await claimJob(db.pool), undefined);
});

test("failures wait before retrying, then stop", async () => {
  await enqueueJob(db.pool, { kind: "x", maxAttempts: 2 });
  for (let attempt = 1; attempt <= 2; attempt++) {
    const job = await claimJob(db.pool);
    assert.equal(job?.attempts, attempt);
    await failJob(db.pool, job, "boom");
    assert.equal(await claimJob(db.pool), undefined);
    await db.pool.query("update jobs set run_at = now()");
  }
  const { rows } = await db.pool.query("select failed_at is not null as failed, last_error from jobs");
  assert.deepEqual(rows, [{ failed: true, last_error: "boom" }]);
});

test("a dedupe key allows one open job", async () => {
  assert.equal(await enqueueJob(db.pool, { kind: "x", dedupeKey: "k" }), true);
  assert.equal(await enqueueJob(db.pool, { kind: "x", dedupeKey: "k" }), false);
  const job = await claimJob(db.pool);
  assert(job);
  await completeJob(db.pool, job);
  assert.equal(await enqueueJob(db.pool, { kind: "x", dedupeKey: "k" }), true);
});
