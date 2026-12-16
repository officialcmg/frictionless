import type { Db } from "./pool.ts";

export type Job = { id: string; kind: string; payload: unknown; attempts: number; leaseToken: string };

/** Adds a job. With a dedupe key, an identical open job is left as it is. */
export async function enqueueJob(
  db: Db,
  job: { kind: string; payload?: unknown; dedupeKey?: string; runAt?: Date; maxAttempts?: number },
): Promise<boolean> {
  const { rowCount } = await db.query(
    `insert into jobs (kind, payload, dedupe_key, run_at, max_attempts)
     values ($1, $2, $3, coalesce($4, now()), coalesce($5, 5))
     on conflict (dedupe_key) where completed_at is null and failed_at is null do nothing`,
    [job.kind, JSON.stringify(job.payload ?? {}), job.dedupeKey ?? null, job.runAt ?? null, job.maxAttempts ?? null],
  );
  return rowCount === 1;
}

/** Leases one ready job. A crashed worker's job becomes available when its lease ends. */
export async function claimJob(db: Db, leaseSeconds = 60): Promise<Job | undefined> {
  await db.query(
    `update jobs set failed_at = now(), last_error = coalesce(last_error, 'lease expired on final attempt')
     where completed_at is null and failed_at is null and attempts >= max_attempts and leased_until < now()`,
  );
  const { rows } = await db.query(
    `update jobs set attempts = attempts + 1, lease_token = gen_random_uuid(),
       leased_until = now() + make_interval(secs => $1)
     where id = (
       select id from jobs
       where completed_at is null and failed_at is null and run_at <= now()
         and attempts < max_attempts and (leased_until is null or leased_until < now())
       order by run_at, id for update skip locked limit 1)
     returning id, kind, payload, attempts, lease_token as "leaseToken"`,
    [leaseSeconds],
  );
  return rows[0];
}

/** False means the lease was lost, so another worker owns the job now. */
export async function completeJob(db: Db, job: Job): Promise<boolean> {
  const { rowCount } = await db.query(
    `update jobs set completed_at = now(), leased_until = null
     where id = $1 and lease_token = $2 and completed_at is null and failed_at is null`,
    [job.id, job.leaseToken],
  );
  return rowCount === 1;
}

export async function failJob(db: Db, job: Job, message: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `update jobs set last_error = $3, leased_until = null, lease_token = null,
       failed_at = case when attempts >= max_attempts then now() end,
       run_at = now() + make_interval(secs => least(3600, 5 * power(2, attempts)))
     where id = $1 and lease_token = $2 and completed_at is null and failed_at is null`,
    [job.id, job.leaseToken, message.slice(0, 500)],
  );
  return rowCount === 1;
}
