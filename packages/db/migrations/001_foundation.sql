-- Identity is the KeyWay account's compressed public key. Addresses can change
-- when a user turns account recovery on, so they are never used as identity.
create table users (
  id uuid primary key default gen_random_uuid(),
  signer_identity text not null unique check (signer_identity ~ '^0x0[23][0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

-- Only hashes of nonces and session tokens are stored.
create table auth_challenges (
  nonce_hash bytea primary key,
  message text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index auth_challenges_expires_at on auth_challenges (expires_at);

create table sessions (
  token_hash bytea primary key,
  user_id uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index sessions_user_id on sessions (user_id);
create index sessions_expires_at on sessions (expires_at);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null default '{}',
  dedupe_key text,
  run_at timestamptz not null default now(),
  attempts integer not null default 0,
  max_attempts integer not null default 5 check (max_attempts > 0),
  lease_token uuid,
  leased_until timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index jobs_ready on jobs (run_at) where completed_at is null and failed_at is null;
create unique index jobs_one_open_per_key on jobs (dedupe_key)
  where completed_at is null and failed_at is null;
