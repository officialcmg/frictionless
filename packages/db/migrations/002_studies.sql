-- Amounts are whole shannons (1 CKB = 100,000,000). Times are UTC instants.
create domain shannons as bigint check (value >= 0);

create function reject_update() returns trigger language plpgsql as $$
begin
  raise exception '% rows cannot be changed', tg_table_name using errcode = 'integrity_constraint_violation';
end $$;

create table studies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users (id),
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  access text not null default 'unlisted' check (access in ('public', 'unlisted')),
  -- Unpublished edits. Publishing copies them into a new study_versions row.
  draft jsonb not null default '{}',
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or current_version_id is not null)
);
create index studies_owner_id on studies (owner_id);

-- What testers agreed to. Never edited: a change is a new version.
create table study_versions (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references studies (id),
  number integer not null check (number > 0),
  name text not null check (length(name) between 1 and 120),
  product text not null check (length(product) between 1 and 120),
  target_url text not null check (target_url ~ '^https://' and length(target_url) <= 2048),
  task text not null check (length(task) between 1 and 2000),
  -- Private to the owner. Never sent to testers.
  learning_goal text not null default '' check (length(learning_goal) <= 2000),
  slots integer not null check (slots between 1 and 100),
  reward shannons not null check (reward > 0),
  follow_up_reward shannons not null,
  follow_up_limit integer not null check (follow_up_limit >= 0 and follow_up_limit <= slots),
  fee_allowance shannons not null,
  -- The most this version can cost. A ceiling, not locked funds.
  max_spend bigint generated always as
    (slots * reward::bigint + follow_up_limit * follow_up_reward::bigint + fee_allowance::bigint) stored,
  published_at timestamptz not null default now(),
  unique (study_id, number),
  unique (study_id, id),
  check (follow_up_limit = 0 or follow_up_reward > 0)
);
create trigger study_versions_immutable before update on study_versions
  for each row execute function reject_update();

-- A study can only point at one of its own versions.
alter table studies add foreign key (id, current_version_id) references study_versions (study_id, id);

create table invites (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references studies (id),
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index invites_study_id on invites (study_id);

-- One row per tester and version, from holding a place to submitting evidence.
create table attempts (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references study_versions (id),
  tester_id uuid not null references users (id),
  status text not null check (status in ('held', 'working', 'submitted', 'expired')),
  slot integer check (slot > 0),
  hold_expires_at timestamptz,
  consented_at timestamptz,
  prediction text check (length(prediction) between 1 and 4000),
  predicted_at timestamptz,
  outcome text check (outcome in ('finished', 'stopped')),
  explanation text check (length(explanation) between 1 and 4000),
  -- Position within the image itself, 0 to 1, so it survives any screen size.
  pin_x double precision check (pin_x between 0 and 1),
  pin_y double precision check (pin_y between 0 and 1),
  pin_description text check (length(pin_description) between 1 and 1000),
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  unique (version_id, tester_id),
  unique (id, tester_id),
  check ((slot is null) = (status = 'expired')),
  check ((hold_expires_at is not null) = (status in ('held', 'working'))),
  check ((prediction is null) = (predicted_at is null)),
  check ((pin_x is null) = (pin_y is null)),
  check (status <> 'held' or prediction is null),
  check (status <> 'working' or prediction is not null),
  check ((status = 'submitted') = (submitted_at is not null)),
  -- Stopping is as complete as finishing. Both need the prediction and what happened.
  check (status <> 'submitted' or (consented_at is not null and prediction is not null
    and outcome is not null and explanation is not null and pin_description is not null))
);
-- Two people can never hold the same place.
create unique index attempts_one_per_slot on attempts (version_id, slot);
create index attempts_tester_id on attempts (tester_id);
create index attempts_hold_expires_at on attempts (hold_expires_at) where hold_expires_at is not null;

create function protect_attempt() returns trigger language plpgsql as $$
begin
  if old.status = 'submitted' then
    raise exception 'A submitted attempt cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  if old.prediction is not null
    and (new.prediction, new.predicted_at) is distinct from (old.prediction, old.predicted_at) then
    raise exception 'The first prediction cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  if (new.id, new.version_id, new.tester_id) is distinct from (old.id, old.version_id, old.tester_id) then
    raise exception 'An attempt cannot be moved' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end $$;
create trigger attempts_protected before update on attempts for each row execute function protect_attempt();

-- One optional question per attempt. Declining it never affects the first reward.
create table follow_ups (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null unique,
  tester_id uuid not null,
  question text not null check (length(question) between 1 and 1000),
  reward shannons not null check (reward > 0),
  created_at timestamptz not null default now(),
  declined_at timestamptz,
  reply text check (length(reply) between 1 and 4000),
  replied_at timestamptz,
  unique (id, tester_id),
  foreign key (attempt_id, tester_id) references attempts (id, tester_id),
  check ((reply is null) = (replied_at is null)),
  check (declined_at is null or replied_at is null)
);

-- Money owed for one piece of work: an attempt or a follow-up reply, never both.
create table rewards (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid unique,
  follow_up_id uuid unique,
  payer_id uuid not null references users (id),
  recipient_id uuid not null references users (id),
  amount shannons not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (id, amount),
  foreign key (attempt_id, recipient_id) references attempts (id, tester_id),
  foreign key (follow_up_id, recipient_id) references follow_ups (id, tester_id),
  check (num_nonnulls(attempt_id, follow_up_id) = 1),
  check (payer_id <> recipient_id)
);
create index rewards_payer_id on rewards (payer_id);
create index rewards_recipient_id on rewards (recipient_id);
create trigger rewards_immutable before update on rewards for each row execute function reject_update();

-- open: ready to pay. dispatched: sending may have started, so the outcome is unknown until checked.
-- settled: paid. void: proven that it can never be paid.
create table invoice_attempts (
  id uuid primary key default gen_random_uuid(),
  reward_id uuid not null,
  network text not null check (network = 'testnet'),
  payment_hash text not null check (payment_hash ~ '^0x[0-9a-f]{64}$'),
  invoice text not null check (length(invoice) between 1 and 4096),
  amount shannons not null,
  max_fee shannons not null,
  expires_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'dispatched', 'settled', 'void')),
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  closed_at timestamptz,
  unique (network, payment_hash),
  -- The invoice must be for exactly the reward's amount.
  foreign key (reward_id, amount) references rewards (id, amount),
  check (status not in ('dispatched', 'settled') or dispatched_at is not null),
  check ((closed_at is not null) = (status in ('settled', 'void')))
);
-- A replacement is possible only after the previous invoice is void, so a reward can't be paid twice.
create unique index invoice_attempts_one_live on invoice_attempts (reward_id) where status <> 'void';

create function protect_invoice_attempt() returns trigger language plpgsql as $$
begin
  if (new.id, new.reward_id, new.network, new.payment_hash, new.invoice, new.amount, new.max_fee, new.expires_at)
    is distinct from
    (old.id, old.reward_id, old.network, old.payment_hash, old.invoice, old.amount, old.max_fee, old.expires_at) then
    raise exception 'Invoice terms cannot be changed' using errcode = 'integrity_constraint_violation';
  end if;
  if new.status <> old.status and (old.status, new.status) not in
    (('open', 'dispatched'), ('open', 'void'), ('dispatched', 'settled'), ('dispatched', 'void')) then
    raise exception 'An invoice cannot go from % to %', old.status, new.status
      using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end $$;
create trigger invoice_attempts_protected before update on invoice_attempts
  for each row execute function protect_invoice_attempt();

-- What each side reported, kept apart so a report is never mistaken for proof.
create table receipt_observations (
  id uuid primary key default gen_random_uuid(),
  invoice_attempt_id uuid not null references invoice_attempts (id),
  source text not null check (source in ('sender', 'recipient', 'provider')),
  status text not null check (status in ('pending', 'succeeded', 'failed')),
  fee shannons,
  observed_by uuid references users (id),
  observed_at timestamptz not null default now(),
  -- Reporting the same thing again changes nothing.
  unique (invoice_attempt_id, source, status),
  -- A provider report comes from our server, never from a user.
  check ((source = 'provider') = (observed_by is null))
);
create trigger receipt_observations_immutable before update on receipt_observations
  for each row execute function reject_update();
