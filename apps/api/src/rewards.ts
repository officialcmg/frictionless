/**
 * Where a submitted attempt's reward stands. Needs `a` (attempts) in scope.
 * "received" requires a settled invoice, which only the tester's own confirmation can cause.
 */
export const rewardState = `case
  when exists (select from rewards r join invoice_attempts i on i.reward_id = r.id where r.attempt_id = a.id and i.status = 'settled') then 'received'
  when exists (select from rewards r join invoice_attempts i on i.reward_id = r.id where r.attempt_id = a.id and i.status = 'dispatched') then 'sending'
  when exists (select from rewards r join invoice_attempts i on i.reward_id = r.id where r.attempt_id = a.id and i.status = 'open' and i.expires_at > now()) then 'ready'
  when exists (select from rewards r where r.attempt_id = a.id) then 'owed'
  when exists (select from clarifications c where c.attempt_id = a.id and c.replied_at is null) then 'needs_reply'
  else 'in_review' end`;

export const rewardId = "(select r.id from rewards r where r.attempt_id = a.id)";

export const toPin = (x: number | null, y: number | null) => (x === null || y === null ? null : { x, y });
