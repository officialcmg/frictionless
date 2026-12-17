-- The payment node a tester is connected to. Payers route through it, because testers' own channels are private.
alter table invoice_attempts add column via_node text check (via_node ~ '^0x0[23][0-9a-f]{64}$');

create or replace function protect_invoice_attempt() returns trigger language plpgsql as $$
begin
  if (new.id, new.reward_id, new.network, new.payment_hash, new.invoice, new.amount, new.max_fee, new.expires_at, new.via_node)
    is distinct from
    (old.id, old.reward_id, old.network, old.payment_hash, old.invoice, old.amount, old.max_fee, old.expires_at, old.via_node) then
    raise exception 'Invoice terms cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  if new.status <> old.status and (old.status, new.status) not in
    (('open', 'dispatched'), ('open', 'void'), ('dispatched', 'settled'), ('dispatched', 'void')) then
    raise exception 'An invoice cannot go from % to %', old.status, new.status
      using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end $$;
