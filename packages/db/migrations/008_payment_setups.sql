-- One setup per person for receiving rewards, and one for paying them.
-- Receiving comes with a single test CKB grant, because a new account has nothing to open a channel with.
create table payment_setups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  kind text not null check (kind in ('receive', 'pay')),
  -- The person's own Fiber node. Our payment node accepts a channel only from a node listed here.
  node_id text not null check (node_id ~ '^0x0[23][0-9a-f]{64}$'),
  created_at timestamptz not null default now(),

  grant_address text,
  grant_amount shannons,
  grant_leased_until timestamptz,
  -- Saved before broadcasting, so a crash can only ever repeat the same transaction.
  grant_raw_tx text,
  grant_tx_hash text check (grant_tx_hash ~ '^0x[0-9a-f]{64}$'),
  grant_signed_at timestamptz,
  grant_confirmed_at timestamptz,
  grant_failed_at timestamptz,
  grant_error text,

  temporary_id text,
  channel_checked_at timestamptz,
  channel_id text,
  channel_attempts integer not null default 0 check (channel_attempts <= 3),

  unique (user_id, kind),
  unique (node_id, kind),
  check ((kind = 'receive') = (grant_address is not null and grant_amount is not null)),
  check ((grant_tx_hash is null) = (grant_raw_tx is null) and (grant_tx_hash is null) = (grant_signed_at is null)),
  check (grant_confirmed_at is null or grant_tx_hash is not null),
  check (grant_failed_at is null or grant_tx_hash is null)
);
create index payment_setups_grants on payment_setups (created_at) where kind = 'receive' and grant_confirmed_at is null and grant_failed_at is null;
create unique index payment_setups_grant_tx on payment_setups (grant_tx_hash);
create unique index payment_setups_grant_address on payment_setups (grant_address);

create function protect_payment_setup() returns trigger language plpgsql as $$
begin
  if (new.user_id, new.kind, new.grant_address, new.grant_amount) is distinct from (old.user_id, old.kind, old.grant_address, old.grant_amount)
    or (old.grant_tx_hash is not null and (new.grant_tx_hash, new.grant_raw_tx) is distinct from (old.grant_tx_hash, old.grant_raw_tx)) then
    raise exception 'A grant cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end $$;
create trigger payment_setups_protected before update on payment_setups for each row execute function protect_payment_setup();
