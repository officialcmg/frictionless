-- A revision starts as a separate draft. Its source is the exact published
-- version, including the task, screenshot and reward the original testers saw.
create table retests (
  revised_study_id uuid primary key references studies (id),
  source_version_id uuid not null unique references study_versions (id)
);
create trigger retests_immutable before update or delete on retests
  for each row execute function reject_update();

-- An expired place still means the tester may have seen the task. Follow the
-- entire chain so the first cohort cannot come back in round three.
create function returning_tester(version uuid, tester uuid) returns boolean
language sql stable as $$
  with recursive previous(id) as (
    select version
    union
    select r.source_version_id from previous p join study_versions v on v.id = p.id
      join retests r on r.revised_study_id = v.study_id
  )
  select exists (select from previous p join attempts a on a.version_id = p.id
    where p.id <> version and a.tester_id = tester)
$$;

create function check_retest_attempt() returns trigger language plpgsql as $$
begin
  if returning_tester(new.version_id, new.tester_id) then
    raise exception 'Returning tester' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger fresh_retest_attempt before insert or update of tester_id, version_id on attempts
  for each row execute function check_retest_attempt();
