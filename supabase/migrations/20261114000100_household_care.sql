-- Phase 5 — Household & caregivers: invitations, member management, care tasks and assignments,
-- Sitter Mode (instructions + time-boxed access), handover reports, share links, activity feed.
-- Plain English: this adds the tables that let several people look after the same pets, each
-- seeing only what the owner allows, and the rules the database itself enforces about that.

-- ── Enums ───────────────────────────────────────────────────────────────────
create type public.pp_invitation_status as enum ('pending', 'accepted', 'declined', 'revoked', 'expired');
create type public.pp_task_type as enum ('feeding', 'walking', 'medication', 'grooming', 'litter', 'enrichment', 'appointment', 'custom');
create type public.pp_share_kind as enum ('handover_report', 'health_passport', 'emergency_card', 'lost_pet_pack', 'vet_visit_prep');

-- ── Who can see whose name ──────────────────────────────────────────────────
-- Profiles are private (read own only). People who share an active household may see each
-- other's name and avatar version — nothing else. This view runs with the database owner's
-- rights and filters by shared membership itself.
create view public.member_profiles with (security_barrier) as
  select p.id, p.full_name, p.display_name, p.avatar_path is not null as has_avatar, p.deactivated_at is not null as deactivated
    from public.profiles p
   where p.id = (select auth.uid())
      or exists (
        select 1 from public.household_members a
          join public.household_members b on b.household_id = a.household_id
         where a.user_id = (select auth.uid()) and a.status = 'active'
           and b.user_id = p.id and b.status = 'active');
revoke all on public.member_profiles from public, anon;
grant select on public.member_profiles to authenticated, service_role;

-- ── Member limit from the plan (like pets) ───────────────────────────────────
create or replace function public.pp_enforce_member_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit bigint;
  v_count bigint;
begin
  if tg_op = 'UPDATE' and not (old.status = 'removed' and new.status = 'active') then
    return new;
  end if;
  if new.status <> 'active' then
    return new;
  end if;
  v_limit := coalesce(public.pp_plan_limit(new.household_id, 'maxMembers'), 1);
  select count(*) into v_count from public.household_members
   where household_id = new.household_id and status = 'active' and id <> new.id;
  if v_count >= v_limit then
    raise exception 'PLAN_LIMIT:maxMembers' using errcode = 'P0001',
      hint = 'Your plan allows ' || v_limit || ' household member(s), including you.';
  end if;
  return new;
end;
$$;
create trigger members_enforce_limit before insert or update of status on public.household_members
  for each row execute function public.pp_enforce_member_limit();

-- Plan features that the database refuses when the plan doesn't include them.
create or replace function public.pp_require_plan_feature(p_household uuid, p_feature text, p_label text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.pp_plan_feature(p_household, p_feature) then
    raise exception 'PLAN_LIMIT:%', p_feature using errcode = 'P0001',
      hint = p_label || ' is part of the Family plan.';
  end if;
end;
$$;
revoke all on function public.pp_require_plan_feature(uuid, text, text) from public, anon;
grant execute on function public.pp_require_plan_feature(uuid, text, text) to authenticated, service_role;

-- ── Invitations ─────────────────────────────────────────────────────────────
create table public.household_invitations (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households (id) on delete cascade,
  email              extensions.citext not null,
  role               public.pp_household_role not null check (role <> 'owner'),
  pet_scope          jsonb not null default '[]'::jsonb check (jsonb_typeof(pet_scope) = 'array'),
  sitter_starts_at   timestamptz,
  sitter_expires_at  timestamptz,
  visible_sections   jsonb not null default '{}'::jsonb check (jsonb_typeof(visible_sections) = 'object'),
  message            text check (char_length(message) <= 500),
  token_hash         text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status             public.pp_invitation_status not null default 'pending',
  expires_at         timestamptz not null,
  invited_by         uuid references public.profiles (id) on delete set null,
  accepted_by        uuid references public.profiles (id) on delete set null,
  accepted_at        timestamptz,
  declined_at        timestamptz,
  revoked_at         timestamptz,
  revoked_by         uuid references public.profiles (id) on delete set null,
  resent_count       int not null default 0,
  last_sent_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((role = 'sitter') = (sitter_starts_at is not null and sitter_expires_at is not null)),
  check (sitter_expires_at is null or sitter_expires_at > sitter_starts_at),
  check (sitter_expires_at is null or sitter_expires_at <= sitter_starts_at + interval '90 days')
);
create unique index household_invitations_pending_idx on public.household_invitations (household_id, email) where status = 'pending';
create index household_invitations_household_idx on public.household_invitations (household_id, created_at desc);
create trigger household_invitations_updated before update on public.household_invitations
  for each row execute function public.pp_set_updated_at();

-- ── Sitter instructions (one set per sitter access) ─────────────────────────
create table public.sitter_instructions (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households (id) on delete cascade,
  sitter_access_id   uuid not null unique references public.sitter_access (id) on delete cascade,
  feeding            text check (char_length(feeding) <= 4000),
  medication         text check (char_length(medication) <= 4000),
  care_notes         text check (char_length(care_notes) <= 4000),
  emergency_notes    text check (char_length(emergency_notes) <= 4000),
  house_notes        text check (char_length(house_notes) <= 4000),
  owner_contact      text check (char_length(owner_contact) <= 500),
  pet_ids            uuid[] not null default '{}',
  created_by         uuid references public.profiles (id) on delete set null,
  updated_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger sitter_instructions_updated before update on public.sitter_instructions
  for each row execute function public.pp_set_updated_at();
create trigger sitter_instructions_author before insert or update on public.sitter_instructions
  for each row execute function public.pp_stamp_author();

alter table public.sitter_access add column if not exists label text check (char_length(label) <= 80);
alter table public.sitter_access add column if not exists started_notified_at timestamptz;
alter table public.sitter_access add column if not exists ended_notified_at timestamptz;

-- Sitter Mode is a Family-plan feature (checked where access is created).
create or replace function public.pp_sitter_access_plan_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.pp_require_plan_feature(new.household_id, 'sitterMode', 'Pet Sitter Mode');
  return new;
end;
$$;
create trigger sitter_access_plan_gate before insert on public.sitter_access
  for each row execute function public.pp_sitter_access_plan_gate();

-- ── Care tasks ──────────────────────────────────────────────────────────────
alter table public.reminders drop constraint reminders_source_type_check;
alter table public.reminders add constraint reminders_source_type_check
  check (source_type in ('medication_schedule', 'preventive_care', 'appointment', 'calendar_event',
                         'vaccination_due', 'refill', 'custom', 'care_task'));

create table public.care_tasks (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households (id) on delete cascade,
  pet_id               uuid references public.pets (id) on delete cascade,
  task_type            public.pp_task_type not null,
  title                text not null check (char_length(title) between 1 and 120),
  instructions         text check (char_length(instructions) <= 4000),
  notes                text check (char_length(notes) <= 2000),
  start_date           date not null,
  local_time           time,
  rrule                text check (char_length(rrule) <= 200),
  until_date           date,
  timezone             text not null check (public.pp_is_valid_timezone(timezone)),
  lead_minutes         int[] not null default '{0}',
  requires_photo_proof boolean not null default false,
  reminder_id          uuid references public.reminders (id) on delete set null,
  medication_id        uuid references public.medications (id) on delete cascade,
  sitter_access_id     uuid references public.sitter_access (id) on delete cascade,
  active               boolean not null default true,
  created_by           uuid references public.profiles (id) on delete set null,
  updated_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (until_date is null or until_date >= start_date)
);
create index care_tasks_household_idx on public.care_tasks (household_id, active);
create index care_tasks_pet_idx on public.care_tasks (pet_id);
create index care_tasks_sitter_idx on public.care_tasks (sitter_access_id);
create trigger care_tasks_updated before update on public.care_tasks
  for each row execute function public.pp_set_updated_at();
create trigger care_tasks_author before insert or update on public.care_tasks
  for each row execute function public.pp_stamp_author();
create trigger care_tasks_pet_household before insert or update on public.care_tasks
  for each row execute function public.pp_enforce_optional_pet_household();
create trigger care_tasks_no_household_change before update on public.care_tasks
  for each row execute function public.pp_prevent_household_change();
create trigger care_tasks_audit after insert or update or delete on public.care_tasks
  for each row execute function public.pp_audit_row_change('care_task');

create table public.task_assignments (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  care_task_id  uuid not null references public.care_tasks (id) on delete cascade,
  member_id     uuid not null references public.household_members (id) on delete cascade,
  assigned_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (care_task_id, member_id)
);
create index task_assignments_member_idx on public.task_assignments (member_id);

-- The assignee must be an active member of the same household.
create or replace function public.pp_enforce_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.household_members m
                  where m.id = new.member_id and m.household_id = new.household_id and m.status = 'active') then
    raise exception 'That person is not an active member of this household' using errcode = '23514';
  end if;
  if not exists (select 1 from public.care_tasks t where t.id = new.care_task_id and t.household_id = new.household_id) then
    raise exception 'Task does not belong to this household' using errcode = '23514';
  end if;
  perform public.pp_require_plan_feature(new.household_id, 'caregiverCoordination', 'Assigning tasks to people');
  return new;
end;
$$;
create trigger task_assignments_check before insert on public.task_assignments
  for each row execute function public.pp_enforce_assignment();

create table public.task_completions (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  care_task_id   uuid not null references public.care_tasks (id) on delete cascade,
  occurrence_id  uuid references public.reminder_occurrences (id) on delete set null,
  completed_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  status         text not null check (status in ('completed', 'skipped')),
  completed_at   timestamptz not null default now(),
  note           text check (char_length(note) <= 1000),
  photo_path     text check (char_length(photo_path) <= 300),
  created_at     timestamptz not null default now()
);
create unique index task_completions_occurrence_idx on public.task_completions (occurrence_id) where occurrence_id is not null;
create index task_completions_task_idx on public.task_completions (care_task_id, completed_at desc);
-- A sitter whose window hasn't opened (or has closed) can still read the household's name and
-- time zone, so the app can say "your access opens on …" instead of asking them to set up a
-- household of their own. Pets, records and everything else stay behind the window check.
create policy "households: sitters read basics outside their window"
  on public.households for select to authenticated
  using (exists (
    select 1 from public.household_members m
     where m.household_id = households.id and m.user_id = (select auth.uid())
       and m.status = 'active' and m.role = 'sitter'
  ));

-- Audit entries for care tasks keep the task title; completions resolve their pet and status
-- so the activity feed can say "completed a task for Biscuit" even after the task is gone.
create or replace function public.pp_audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity text := tg_argv[0];
  v_changed text[];
  v_row jsonb;
  v_household uuid;
  v_pet uuid;
  v_details jsonb := '{}'::jsonb;
begin
  v_row := to_jsonb(coalesce(new, old));
  v_household := (v_row ->> 'household_id')::uuid;
  v_pet := case
             when tg_table_name = 'pets' then (v_row ->> 'id')::uuid
             else nullif(v_row ->> 'pet_id', '')::uuid
           end;

  if tg_op = 'UPDATE' then
    select array_agg(key order by key) into v_changed
    from jsonb_each(to_jsonb(new)) n
    where key not in ('updated_at', 'updated_by')
      and n.value is distinct from (to_jsonb(old) -> key);
    if v_changed is null then
      return new;
    end if;
    v_details := jsonb_build_object('changed_fields', to_jsonb(v_changed));
  end if;

  if tg_table_name = 'pets' then
    v_details := v_details || jsonb_build_object('pet_name', v_row ->> 'name');
  end if;
  if tg_table_name = 'pet_documents' or tg_table_name = 'care_tasks' or tg_table_name = 'care_handover_reports' then
    v_details := v_details || jsonb_build_object('title', v_row ->> 'title');
  end if;
  if tg_table_name = 'task_completions' then
    select t.pet_id, v_details || jsonb_build_object('title', t.title, 'status', v_row ->> 'status', 'has_note', (v_row ->> 'note') is not null)
      into v_pet, v_details
      from public.care_tasks t where t.id = (v_row ->> 'care_task_id')::uuid;
  end if;

  -- When a whole household is being deleted, its audit rows go too; skip logging.
  if tg_op = 'DELETE' and not exists (select 1 from public.households where id = v_household) then
    return old;
  end if;
  -- Child rows removed because their pet was deleted are covered by the pet's own entry.
  if tg_op = 'DELETE' and tg_table_name <> 'pets' and v_pet is not null
     and not exists (select 1 from public.pets where id = v_pet) then
    return old;
  end if;

  perform public.pp_audit(
    v_household,
    v_entity || '.' || case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    v_entity,
    (v_row ->> 'id')::uuid,
    case when tg_op = 'DELETE' and tg_table_name = 'pets' then null else v_pet end,
    v_details
  );
  return coalesce(new, old);
end;
$$;

create trigger task_completions_audit after insert or delete on public.task_completions
  for each row execute function public.pp_audit_row_change('task_completion');

-- ── Handover reports & share links ──────────────────────────────────────────
create table public.care_handover_reports (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households (id) on delete cascade,
  title              text not null check (char_length(title) between 1 and 120),
  pet_ids            uuid[] not null check (cardinality(pet_ids) >= 1),
  sections           jsonb not null default '{}'::jsonb check (jsonb_typeof(sections) = 'object'),
  sitter_access_id   uuid references public.sitter_access (id) on delete set null,
  valid_from         date,
  valid_until        date,
  created_by         uuid references public.profiles (id) on delete set null,
  updated_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (valid_until is null or valid_from is null or valid_until >= valid_from)
);
create index care_handover_reports_household_idx on public.care_handover_reports (household_id, updated_at desc);
create trigger care_handover_reports_updated before update on public.care_handover_reports
  for each row execute function public.pp_set_updated_at();
create trigger care_handover_reports_author before insert or update on public.care_handover_reports
  for each row execute function public.pp_stamp_author();
create trigger care_handover_reports_audit after insert or update or delete on public.care_handover_reports
  for each row execute function public.pp_audit_row_change('handover_report');

create table public.share_links (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  kind              public.pp_share_kind not null,
  subject_id        uuid not null,
  token_hash        text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  passcode_hash     text,
  snapshot          jsonb not null,
  allow_downloads   boolean not null default false,
  expires_at        timestamptz not null,
  revoked_at        timestamptz,
  revoked_by        uuid references public.profiles (id) on delete set null,
  access_count      int not null default 0,
  last_accessed_at  timestamptz,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  check (expires_at <= created_at + interval '90 days'),
  check (expires_at > created_at)
);
create index share_links_household_idx on public.share_links (household_id, created_at desc);
create index share_links_subject_idx on public.share_links (kind, subject_id);
create trigger share_links_audit after insert or update or delete on public.share_links
  for each row execute function public.pp_audit_row_change('share_link');

create table public.share_link_accesses (
  id             bigint generated always as identity primary key,
  share_link_id  uuid not null references public.share_links (id) on delete cascade,
  accessed_at    timestamptz not null default now(),
  ip_prefix      text check (char_length(ip_prefix) <= 64),
  user_agent     text check (char_length(user_agent) <= 120),
  outcome        text not null check (outcome in ('ok', 'expired', 'revoked', 'bad_passcode', 'not_found'))
);
create index share_link_accesses_link_idx on public.share_link_accesses (share_link_id, accessed_at desc);

-- ── Ownership transfer (one function; audited; owner only) ───────────────────
create or replace function public.pp_transfer_ownership(p_household uuid, p_new_owner_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old uuid;
  v_new_user uuid;
begin
  if not public.pp_is_household_owner(p_household) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select id into v_old from public.household_members where household_id = p_household and user_id = v_uid and role = 'owner' and status = 'active';
  select user_id into v_new_user from public.household_members
   where id = p_new_owner_member and household_id = p_household and status = 'active' and role in ('family', 'caregiver');
  if v_new_user is null then
    raise exception 'The new owner must be an active family member or caregiver of this household' using errcode = '23514';
  end if;
  if exists (select 1 from public.household_members where user_id = v_new_user and role = 'owner' and status = 'active') then
    raise exception 'ALREADY_OWNS_HOUSEHOLD' using errcode = '23505';
  end if;
  update public.household_members set role = 'family', permissions_template = 'family' where id = v_old;
  update public.household_members set role = 'owner', permissions_template = 'owner' where id = p_new_owner_member;
  -- The new owner needs no per-pet rows; the old owner gets full family access to every pet.
  insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_view_documents,
                                      can_manage_documents, can_edit_records, can_complete_tasks)
  select p_household, p.id, v_old, true, true, true, true, true, true
    from public.pets p where p.household_id = p_household
  on conflict (pet_id, member_id) do update set can_view = true, can_view_health = true, can_view_documents = true,
    can_manage_documents = true, can_edit_records = true, can_complete_tasks = true;
  delete from public.pet_permissions where member_id = p_new_owner_member;
  update public.subscriptions set purchaser_user_id = v_new_user where household_id = p_household and purchaser_user_id = v_uid;
  perform public.pp_audit(p_household, 'household.ownership_transferred', 'household', p_household, null,
                          jsonb_build_object('new_owner_member_id', p_new_owner_member));
end;
$$;
revoke all on function public.pp_transfer_ownership(uuid, uuid) from public, anon;
grant execute on function public.pp_transfer_ownership(uuid, uuid) to authenticated, service_role;

-- Does the caller's membership row match (for "assigned to me" checks)?
create or replace function public.pp_my_member_id(p_household uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.household_members m
   where m.household_id = p_household and m.user_id = (select auth.uid()) and m.status = 'active' limit 1;
$$;
revoke all on function public.pp_my_member_id(uuid) from public, anon;
grant execute on function public.pp_my_member_id(uuid) to authenticated, service_role;

-- Is the caller a sitter whose access covers this task / pet right now?
create or replace function public.pp_sitter_can_see_task(p_task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.care_tasks t
      join public.household_members m on m.household_id = t.household_id and m.user_id = (select auth.uid()) and m.status = 'active'
      join public.sitter_access sa on sa.member_id = m.id and sa.revoked_at is null and now() >= sa.starts_at and now() < sa.expires_at
     where t.id = p_task
       and (t.sitter_access_id = sa.id
            or exists (select 1 from public.task_assignments a where a.care_task_id = t.id and a.member_id = m.id)));
$$;
revoke all on function public.pp_sitter_can_see_task(uuid) from public, anon;
grant execute on function public.pp_sitter_can_see_task(uuid) to authenticated, service_role;

-- ── Security ────────────────────────────────────────────────────────────────
alter table public.household_invitations enable row level security;
alter table public.sitter_instructions enable row level security;
alter table public.care_tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.task_completions enable row level security;
alter table public.care_handover_reports enable row level security;
alter table public.share_links enable row level security;
alter table public.share_link_accesses enable row level security;
revoke all on public.household_invitations, public.sitter_instructions, public.care_tasks, public.task_assignments,
  public.task_completions, public.care_handover_reports, public.share_links, public.share_link_accesses
  from anon, authenticated;

-- Invitations: the owner (and whoever can invite) sees them; all writes happen on the server.
grant select on public.household_invitations to authenticated;
create policy "invitations: owner and inviters read"
  on public.household_invitations for select to authenticated
  using (public.pp_is_household_owner(household_id) or invited_by = (select auth.uid()));

-- Sitter instructions: owner/family write; the sitter reads their own set during the window.
grant select, insert, delete on public.sitter_instructions to authenticated;
grant update (feeding, medication, care_notes, emergency_notes, house_notes, owner_contact, pet_ids, updated_by)
  on public.sitter_instructions to authenticated;
create policy "sitter_instructions: owner/family read, sitter reads own"
  on public.sitter_instructions for select to authenticated
  using (
    coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false)
    or exists (select 1 from public.sitter_access sa join public.household_members m on m.id = sa.member_id
                where sa.id = sitter_access_id and m.user_id = (select auth.uid())
                  and sa.revoked_at is null and now() >= sa.starts_at and now() < sa.expires_at)
  );
create policy "sitter_instructions: owner/family write"
  on public.sitter_instructions for insert to authenticated
  with check (coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false));
create policy "sitter_instructions: owner/family change"
  on public.sitter_instructions for update to authenticated
  using (coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false))
  with check (coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false));
create policy "sitter_instructions: owner deletes"
  on public.sitter_instructions for delete to authenticated
  using (public.pp_is_household_owner(household_id));

-- Care tasks: members who can see the pet (household-wide → any member); sitters only their tasks.
grant select, insert, delete on public.care_tasks to authenticated;
grant update (task_type, title, instructions, notes, start_date, local_time, rrule, until_date, timezone, lead_minutes,
              requires_photo_proof, reminder_id, medication_id, active, updated_by)
  on public.care_tasks to authenticated;
create policy "care_tasks: read"
  on public.care_tasks for select to authenticated
  using (
    case when public.pp_household_role(household_id) = 'sitter'
         then public.pp_sitter_can_see_task(id)
         else public.pp_can_household_item(household_id, pet_id, 'view') end
  );
create policy "care_tasks: add"
  on public.care_tasks for insert to authenticated
  with check (public.pp_can_household_item(household_id, pet_id, 'edit_records'));
create policy "care_tasks: change"
  on public.care_tasks for update to authenticated
  using (public.pp_can_household_item(household_id, pet_id, 'edit_records'))
  with check (public.pp_can_household_item(household_id, pet_id, 'edit_records'));
create policy "care_tasks: delete"
  on public.care_tasks for delete to authenticated
  using (public.pp_can_household_item(household_id, pet_id, 'edit_records'));

grant select, insert, delete on public.task_assignments to authenticated;
create policy "task_assignments: read with the task"
  on public.task_assignments for select to authenticated
  using (exists (select 1 from public.care_tasks t where t.id = care_task_id));
create policy "task_assignments: owner/family assign"
  on public.task_assignments for insert to authenticated
  with check (coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false)
              and exists (select 1 from public.care_tasks t where t.id = care_task_id));
create policy "task_assignments: owner/family unassign"
  on public.task_assignments for delete to authenticated
  using (coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false));

grant select, insert, delete on public.task_completions to authenticated;
create policy "task_completions: read with the task"
  on public.task_completions for select to authenticated
  using (exists (select 1 from public.care_tasks t where t.id = care_task_id));
create policy "task_completions: complete as yourself with permission"
  on public.task_completions for insert to authenticated
  with check (
    completed_by = (select auth.uid())
    and exists (select 1 from public.care_tasks t where t.id = care_task_id
                 and (public.pp_can_household_item(t.household_id, t.pet_id, 'complete_tasks')
                      or public.pp_sitter_can_see_task(t.id)))
  );
create policy "task_completions: undo your own, or owner/family"
  on public.task_completions for delete to authenticated
  using (completed_by = (select auth.uid()) or coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false));

-- Handover reports: owner and family.
grant select, insert, delete on public.care_handover_reports to authenticated;
grant update (title, pet_ids, sections, sitter_access_id, valid_from, valid_until, updated_by) on public.care_handover_reports to authenticated;
create policy "handover: owner/family"
  on public.care_handover_reports for all to authenticated
  using (coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false))
  with check (coalesce(public.pp_household_role(household_id) in ('owner', 'family'), false));

-- Share links: owner (or members with manage_sharing on every pet involved — checked on the server).
-- The public viewer never touches this table directly; the server resolves the token.
grant select on public.share_links to authenticated;
create policy "share_links: owner reads, creator reads own"
  on public.share_links for select to authenticated
  using (public.pp_is_household_owner(household_id) or created_by = (select auth.uid()));
grant select on public.share_link_accesses to authenticated;
create policy "share_link_accesses: with the link"
  on public.share_link_accesses for select to authenticated
  using (exists (select 1 from public.share_links l where l.id = share_link_id));

-- Members may now be read by anyone in the household (already) — add the pet-permission row
-- visibility caregivers need to understand their own access (already: own rows).

-- ── Notifications for the invitation / sitter lifecycle are created by the server. ──────
