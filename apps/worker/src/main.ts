import { setTimeout as sleep } from "node:timers/promises";
import { claimJob, completeJob, createPool, enqueueJob, expireHolds, failJob, isMigrated, type Job, type Pool } from "@frictionless/db";

// Jobs here must be safe to repeat. Sending or retrying a payment is never a job.
const handlers: Record<string, (pool: Pool, job: Job) => Promise<void>> = {
  async "auth.cleanup"(pool) {
    await pool.query("delete from auth_challenges where expires_at < now() - interval '1 day'");
    await pool.query("delete from sessions where expires_at < now() - interval '7 days'");
    await pool.query("delete from jobs where completed_at < now() - interval '1 day'");
  },
  async "attempts.expire"(pool) {
    await expireHolds(pool);
  },
};

const schedule = [
  { kind: "auth.cleanup", everyMs: 60 * 60 * 1000, next: 0 },
  { kind: "attempts.expire", everyMs: 60 * 1000, next: 0 },
];

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const pool = createPool(url);
const stop = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => stop.abort());

console.log("worker started");
// It can start before the API has updated the database. Its first jobs must not run against the old tables.
while (!stop.signal.aborted && !(await isMigrated(pool).catch(() => false))) {
  console.log("waiting for the database to be updated");
  await sleep(3_000, undefined, { signal: stop.signal }).catch(() => {});
}
while (!stop.signal.aborted) {
  try {
    for (const item of schedule) {
      if (Date.now() < item.next) continue;
      await enqueueJob(pool, { kind: item.kind, dedupeKey: item.kind });
      item.next = Date.now() + item.everyMs;
    }
    const job = await claimJob(pool);
    if (job) {
      try {
        const handler = handlers[job.kind];
        if (!handler) throw new Error(`No handler for ${job.kind}`);
        await handler(pool, job);
        await completeJob(pool, job);
        console.log(`job done kind=${job.kind} attempt=${job.attempts}`);
      } catch (error) {
        await failJob(pool, job, error instanceof Error ? error.message : "unknown error");
        console.error(`job failed kind=${job.kind} attempt=${job.attempts}`);
      }
      continue;
    }
  } catch (error) {
    console.error("worker could not reach the database:", error instanceof Error ? error.message : error);
  }
  await sleep(2_000, undefined, { signal: stop.signal }).catch(() => {});
}
await pool.end();
console.log("worker stopped");
