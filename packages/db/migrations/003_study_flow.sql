-- Reference screenshots, re-encoded by the API so no metadata or active content survives.
create table images (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references studies (id),
  content_type text not null check (content_type = 'image/webp'),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  data bytea not null check (octet_length(data) <= 4194304),
  created_at timestamptz not null default now(),
  unique (id, study_id)
);
create index images_study_id on images (study_id);

-- Rises with every saved draft, so publishing can't use terms the owner hasn't seen.
alter table studies add column revision integer not null default 0;

alter table study_versions
  add column device text not null default 'any' check (device in ('desktop', 'mobile', 'any')),
  add column minutes integer not null default 5 check (minutes between 1 and 60),
  add column experience text not null default '' check (length(experience) <= 200),
  add column image_id uuid,
  add foreign key (image_id, study_id) references images (id, study_id),
  -- Without a link, testers work from the screenshot alone.
  alter column target_url drop not null;
alter table study_versions
  alter column device drop default, alter column minutes drop default, alter column experience drop default;

alter table attempts add unique (id, version_id);

-- A request for one missing piece of evidence. The submitted attempt itself never changes.
create table clarifications (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references attempts (id),
  reason text not null check (reason in ('pin', 'explanation', 'other')),
  note text not null check (length(note) between 1 and 1000),
  created_at timestamptz not null default now(),
  reply text check (length(reply) between 1 and 4000),
  pin_x double precision check (pin_x between 0 and 1),
  pin_y double precision check (pin_y between 0 and 1),
  replied_at timestamptz,
  check ((reply is null) = (replied_at is null)),
  check ((pin_x is null) = (pin_y is null)),
  check (pin_x is null or replied_at is not null)
);
create index clarifications_attempt_id on clarifications (attempt_id);
create unique index clarifications_one_open on clarifications (attempt_id) where replied_at is null;

-- Issues the owner names, linked to the attempts that show them. Counts always come from these links.
create table findings (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references study_versions (id),
  title text not null check (length(title) between 1 and 200),
  suggestion text not null default '' check (length(suggestion) <= 1000),
  created_at timestamptz not null default now(),
  unique (id, version_id)
);
create index findings_version_id on findings (version_id);
create table finding_attempts (
  finding_id uuid not null,
  attempt_id uuid not null,
  version_id uuid not null,
  primary key (finding_id, attempt_id),
  foreign key (finding_id, version_id) references findings (id, version_id) on delete cascade,
  foreign key (attempt_id, version_id) references attempts (id, version_id)
);
create index finding_attempts_attempt_id on finding_attempts (attempt_id);
