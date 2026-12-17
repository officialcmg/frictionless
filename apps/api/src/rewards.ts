import type { FollowUp } from "@frictionless/contracts";
import type { Db } from "@frictionless/db";

// "received" requires a settled invoice. Only our payment node or the tester's own wallet can cause that, never the researcher.
const paidState = (match: string, waiting: string) => `case
  when exists (select from rewards r join invoice_attempts i on i.reward_id = r.id where ${match} and i.status = 'settled') then 'received'
  when exists (select from rewards r join invoice_attempts i on i.reward_id = r.id where ${match} and i.status = 'dispatched') then 'sending'
  when exists (select from rewards r join invoice_attempts i on i.reward_id = r.id where ${match} and i.status = 'open' and i.expires_at > now()) then 'ready'
  when exists (select from rewards r where ${match}) then 'owed'
  ${waiting} else 'in_review' end`;

/** Where a submitted attempt's reward stands. Needs `a` (attempts) in scope. */
export const rewardState = paidState("r.attempt_id = a.id",
  "when exists (select from clarifications c where c.attempt_id = a.id and c.replied_at is null) then 'needs_reply'");
export const rewardId = "(select r.id from rewards r where r.attempt_id = a.id)";

/** The same for an answered follow-up. Needs `f` (follow_ups) in scope. */
export const followUpState = paidState("r.follow_up_id = f.id", "");

export const toPin = (x: number | null, y: number | null) => (x === null || y === null ? null : { x, y });

export async function findFollowUp(db: Db, attemptId: string): Promise<FollowUp | null> {
  const { rows: [f] } = await db.query(
    `select f.id, f.question, f.reward::text as reward, f.reply, f.declined_at, (select r.id from rewards r where r.follow_up_id = f.id) as "rewardId",
       case when f.reply is not null then ${followUpState} end as "rewardState"
     from follow_ups f where f.attempt_id = $1`, [attemptId]);
  if (!f) return null;
  const { declined_at: declined, ...rest } = f;
  return { ...rest, state: declined ? "declined" : f.reply ? "replied" : "asked" };
}
