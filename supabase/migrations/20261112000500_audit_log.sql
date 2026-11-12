-- PawPilot · Migration 0005 · Care activity audit trail (Module 22) + authorship stamping
-- Plain English: an append-only diary of important actions — who did what, when, to which record.
-- It stores field NAMES that changed, never passwords, tokens or the sensitive values themselves.

create table public.audit_logs (
  id            bigint generated always as identity primary key,
  household_id  uuid references public.households (id) on delete cascade,
  actor_id      uuid references public.profiles (id) on delete set null,
  actor_label   text not null,
  action        text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type   text not null check (char_length(entity_type) <= 60),
  entity_id     uuid,
  pet_id        uuid,
  details       jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at    timestamptz not null default now()
);
create index audit_logs_household_idx on public.audit_logs (household_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- Keys that must never appear in audit details.
create or replace function public.pp_audit_details_are_safe(d jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not (d::text ~* '"(password|token|secret|access_token|refresh_token|api_key|authorization)"');
$$;
alter table public.audit_logs add constraint audit_logs_no_secrets check (public.pp_audit_details_are_safe(details));

-- The ONLY way to write an audit entry. Callers can only log into households they belong to.
create or replace function public.pp_audit(
  p_household_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_pet_id uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_label text;
begin
  if v_uid is not null and p_household_id is not null
     and not exists (select 1 from public.household_members
                     where household_id = p_household_id and user_id = v_uid) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;

  select coalesce(nullif(display_name, ''), nullif(full_name, ''), 'A household member')
    into v_label from public.profiles where id = v_uid;

  insert into public.audit_logs (household_id, actor_id, actor_label, action, entity_type, entity_id, pet_id, details)
  values (p_household_id, v_uid, coalesce(v_label, 'PawPilot'), p_action, p_entity_type, p_entity_id, p_pet_id,
          coalesce(p_details, '{}'::jsonb));
end;
$$;

revoke all on function public.pp_audit(uuid, text, text, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.pp_audit(uuid, text, text, uuid, uuid, jsonb) to authenticated, service_role;

-- ── Automatic auditing for core tables (cannot be bypassed by any client) ───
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

create trigger pets_audit after insert or update or delete on public.pets
  for each row execute function public.pp_audit_row_change('pet');
create trigger pet_permissions_audit after insert or update or delete on public.pet_permissions
  for each row execute function public.pp_audit_row_change('permissions');
create trigger sitter_access_audit after insert or update on public.sitter_access
  for each row execute function public.pp_audit_row_change('sitter_access');

-- ── Authorship stamping: created_by / updated_by always reflect the real caller ──
create or replace function public.pp_stamp_author()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is not null then
    if tg_op = 'INSERT' then
      new.created_by := v_uid;
    end if;
    new.updated_by := v_uid;
  end if;
  return new;
end;
$$;

create trigger pets_stamp_author before insert or update on public.pets
  for each row execute function public.pp_stamp_author();

-- ── Security ────────────────────────────────────────────────────────────────
alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;

create policy "audit: visible to owner, viewers of the pet, and the actor"
  on public.audit_logs for select to authenticated
  using (
    (household_id is null and actor_id = (select auth.uid()))
    or (household_id is not null and public.pp_is_household_owner(household_id))
    or (household_id is not null and pet_id is not null and public.pp_has_pet_perm(pet_id, 'view'))
    or (household_id is not null and actor_id = (select auth.uid()) and public.pp_is_household_member(household_id))
  );
