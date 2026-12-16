-- A link to a study's totals only. Made and turned off by its owner.
create table report_links (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references studies (id),
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index report_links_one_live on report_links (study_id) where revoked_at is null;
