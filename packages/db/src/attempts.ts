import type { Db, Pool } from "./pool.ts";
import { transaction } from "./pool.ts";

/** Before starting, and while working. Each saved step should renew the working hold. */
const HOLD = { held: "10 minutes", working: "2 hours" };

export type ClaimResult =
  | { ok: true; attemptId: string; resumed: boolean }
  | { ok: false; reason: "not_open" | "own_study" | "already_submitted" | "full" };

/**
 * Holds a place in a study. Asking again returns the place already held.
 * The caller checks study access, consent and payment readiness first. Consent is recorded with the place.
 */
export function claimSlot(pool: Pool, versionId: string, testerId: string): Promise<ClaimResult> {
  return transaction(pool, async (db) => {
    // Everyone claiming this study, and its owner closing it, takes turns on this row.
    const { rows: [study] } = await db.query(
      `select s.owner_id, v.slots from studies s join study_versions v on v.id = s.current_version_id
       where s.current_version_id = $1 and s.status = 'open' for update of s`,
      [versionId],
    );
    if (!study) return { ok: false, reason: "not_open" };
    if (study.owner_id === testerId) return { ok: false, reason: "own_study" };

    await expireHolds(db, versionId);
    const { rows: [existing] } = await db.query(
      "select id, status from attempts where version_id = $1 and tester_id = $2",
      [versionId, testerId],
    );
    if (existing?.status === "submitted") return { ok: false, reason: "already_submitted" };
    if (existing && existing.status !== "expired") return { ok: true, attemptId: existing.id, resumed: true };

    const { rows: [free] } = await db.query(
      `select min(slot) as slot from generate_series(1, $2::int) slot
       where not exists (select from attempts a where a.version_id = $1 and a.slot = slot.slot)`,
      [versionId, study.slots],
    );
    if (!free.slot) return { ok: false, reason: "full" };

    // Someone returning after their hold ended keeps their first prediction.
    const { rows: [attempt] } = await db.query(
      `insert into attempts (version_id, tester_id, status, slot, hold_expires_at, consented_at)
       values ($1, $2, 'held', $3, now() + $4::interval, now())
       on conflict (version_id, tester_id) do update set slot = excluded.slot,
         status = case when attempts.prediction is null then 'held' else 'working' end,
         hold_expires_at = case when attempts.prediction is null then excluded.hold_expires_at else now() + $5::interval end
       returning id`,
      [versionId, testerId, free.slot, HOLD.held, HOLD.working],
    );
    return { ok: true, attemptId: attempt.id, resumed: Boolean(existing) };
  });
}

export type StepResult = { ok: true } | { ok: false; reason: "not_found" | "already_saved" | "expired" | "not_started" | "full" };

const findAttempt = async (db: Db, attemptId: string, testerId: string) => (await db.query(
  "select status, version_id, prediction from attempts where id = $1 and tester_id = $2", [attemptId, testerId])).rows[0];

/** Saves the first prediction, once. Sending the same text again is fine, different text is refused. */
export async function savePrediction(pool: Pool, attemptId: string, testerId: string, prediction: string): Promise<StepResult> {
  const { rowCount } = await pool.query(
    `update attempts set status = 'working', prediction = $3, predicted_at = now(), hold_expires_at = now() + $4::interval
     where id = $1 and tester_id = $2 and status = 'held'`,
    [attemptId, testerId, prediction, HOLD.working],
  );
  if (rowCount) return { ok: true };
  const attempt = await findAttempt(pool, attemptId, testerId);
  if (!attempt) return { ok: false, reason: "not_found" };
  if (attempt.prediction === prediction) return { ok: true };
  return { ok: false, reason: attempt.prediction === null ? "expired" : "already_saved" };
}

export type Evidence = {
  outcome: "finished" | "stopped"; explanation: string; pin: { x: number; y: number } | null; pinDescription: string;
};

/** Submits once. If the hold ran out, takes the place back first, so finished work isn't lost while places remain. */
export async function submitAttempt(pool: Pool, attemptId: string, testerId: string, evidence: Evidence): Promise<StepResult> {
  const submit = () => pool.query(
    `update attempts set status = 'submitted', submitted_at = now(), hold_expires_at = null,
       outcome = $3, explanation = $4, pin_x = $5, pin_y = $6, pin_description = $7
     where id = $1 and tester_id = $2 and status = 'working'`,
    [attemptId, testerId, evidence.outcome, evidence.explanation, evidence.pin?.x ?? null, evidence.pin?.y ?? null, evidence.pinDescription],
  );
  if ((await submit()).rowCount) return { ok: true };
  const attempt = await findAttempt(pool, attemptId, testerId);
  if (!attempt) return { ok: false, reason: "not_found" };
  if (attempt.status === "submitted") return { ok: false, reason: "already_saved" };
  if (attempt.prediction === null) return { ok: false, reason: "not_started" };
  const claim = await claimSlot(pool, attempt.version_id, testerId);
  if (!claim.ok) return { ok: false, reason: "full" };
  return (await submit()).rowCount ? { ok: true } : { ok: false, reason: "already_saved" };
}

/** Frees places whose hold ended. Submitted work has no hold, so it can never expire. */
export async function expireHolds(db: Db, versionId?: string): Promise<number> {
  const { rowCount } = await db.query(
    `update attempts set status = 'expired', slot = null, hold_expires_at = null
     where id in (
       -- Always locked in the same order, so a claim and the cleanup job can't block each other.
       select id from attempts where hold_expires_at <= now() and ($1::uuid is null or version_id = $1)
       order by id for update)
       and hold_expires_at <= now()`,
    [versionId ?? null],
  );
  return rowCount ?? 0;
}
