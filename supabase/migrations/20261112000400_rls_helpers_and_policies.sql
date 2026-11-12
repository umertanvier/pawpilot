-- PawPilot · Migration 0004 · Authorization helper functions + Row Level Security policies
-- Plain English: these functions answer "is the signed-in person allowed to see/do this?"
-- Every table policy calls them, so the rules live in ONE place inside the database.
--
-- They are SECURITY DEFINER (run with elevated rights so they can read membership tables
-- without recursion) and pin search_path to avoid hijacking. They only ever answer
-- questions about auth.uid() — the caller — never about arbitrary users.

-- Is the caller an active member of the household? Sitters count only inside an open window.
create or replace function public.pp_is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members m
    where m.household_id = p_household_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (
        m.role <> 'sitter'
        or exists (
          select 1 from public.sitter_access sa
          where sa.member_id = m.id
            and sa.revoked_at is null
            and now() >= sa.starts_at
            and now() < sa.expires_at
        )
      )
  );
$$;

-- The caller's active role in the household (null if none / sitter window closed).
create or replace function public.pp_household_role(p_household_id uuid)
returns public.pp_household_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.household_members m
  where m.household_id = p_household_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
    and public.pp_is_household_member(p_household_id)
  limit 1;
$$;

create or replace function public.pp_is_household_owner(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.pp_household_role(p_household_id) = 'owner', false);
$$;

-- Effective per-pet permission. Owner: everything. Others: their pet_permissions flags,
-- and sitters only while their access window is open and not revoked.
create or replace function public.pp_has_pet_perm(p_pet_id uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pets p
    join public.household_members m
      on m.household_id = p.household_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
    where p.id = p_pet_id
      and (
        m.role = 'owner'
        or (
          (
            m.role <> 'sitter'
            or exists (
              select 1 from public.sitter_access sa
              where sa.member_id = m.id
                and sa.revoked_at is null
                and now() >= sa.starts_at
                and now() < sa.expires_at
            )
          )
          and exists (
            select 1 from public.pet_permissions pp
            where pp.pet_id = p.id
              and pp.member_id = m.id
              and case p_perm
                    when 'view'              then pp.can_view
                    when 'view_health'       then pp.can_view_health
                    when 'view_documents'    then pp.can_view_documents or pp.can_manage_documents
                    when 'manage_documents'  then pp.can_manage_documents
                    when 'edit_records'      then pp.can_edit_records
                    when 'complete_tasks'    then pp.can_complete_tasks
                    when 'view_expenses'     then pp.can_view_expenses or pp.can_manage_expenses
                    when 'manage_expenses'   then pp.can_manage_expenses
                    when 'view_insurance'    then pp.can_view_insurance
                    when 'manage_sharing'    then pp.can_manage_sharing
                    when 'invite'            then pp.can_invite
                    else false
                  end
          )
        )
      )
  );
$$;

revoke all on function public.pp_is_household_member(uuid) from public, anon, authenticated;
revoke all on function public.pp_household_role(uuid) from public, anon, authenticated;
revoke all on function public.pp_is_household_owner(uuid) from public, anon, authenticated;
revoke all on function public.pp_has_pet_perm(uuid, text) from public, anon, authenticated;
grant execute on function public.pp_is_household_member(uuid) to authenticated, service_role;
grant execute on function public.pp_household_role(uuid) to authenticated, service_role;
grant execute on function public.pp_is_household_owner(uuid) to authenticated, service_role;
grant execute on function public.pp_has_pet_perm(uuid, text) to authenticated, service_role;

-- ── Enable RLS everywhere (default deny) ────────────────────────────────────
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.pets enable row level security;
alter table public.pet_permissions enable row level security;
alter table public.sitter_access enable row level security;

revoke all on public.households, public.household_members, public.pets,
              public.pet_permissions, public.sitter_access from anon, authenticated;

-- ── households ──────────────────────────────────────────────────────────────
grant select on public.households to authenticated;
grant update (name, timezone) on public.households to authenticated;
-- Creation goes through create_household(); deletion through the account/household workflow.

create policy "households: members read"
  on public.households for select to authenticated
  using (public.pp_is_household_member(id));

create policy "households: owner updates name/timezone"
  on public.households for update to authenticated
  using (public.pp_is_household_owner(id))
  with check (public.pp_is_household_owner(id));

-- ── household_members ───────────────────────────────────────────────────────
grant select on public.household_members to authenticated;
-- Joining, role changes and removal happen through server-side functions (Phase 5).

create policy "members: members read their household's members"
  on public.household_members for select to authenticated
  using (user_id = (select auth.uid()) or public.pp_is_household_member(household_id));

-- ── pets ────────────────────────────────────────────────────────────────────
grant select, insert, delete on public.pets to authenticated;
grant update (name, species, breed, date_of_birth, estimated_birth_month, age_is_estimated, sex,
              neuter_status, color, identifying_features, microchip_number, adoption_date, photo_path,
              allergies, sensitivities, medical_conditions, special_care_notes, insurance_provider,
              insurance_policy_summary, custom_notes, archived_at, updated_by)
  on public.pets to authenticated;

create policy "pets: read with view permission"
  on public.pets for select to authenticated
  using (public.pp_has_pet_perm(id, 'view'));

create policy "pets: owner or family adds pets"
  on public.pets for insert to authenticated
  with check (
    public.pp_household_role(household_id) in ('owner', 'family')
    and created_by = (select auth.uid())
  );

create policy "pets: edit with edit_records permission"
  on public.pets for update to authenticated
  using (public.pp_has_pet_perm(id, 'edit_records'))
  with check (public.pp_has_pet_perm(id, 'edit_records'));

create policy "pets: only owner deletes"
  on public.pets for delete to authenticated
  using (public.pp_is_household_owner(household_id));

-- ── pet_permissions ─────────────────────────────────────────────────────────
grant select, insert, update, delete on public.pet_permissions to authenticated;

create policy "pet_permissions: owner reads all, members read their own"
  on public.pet_permissions for select to authenticated
  using (
    public.pp_is_household_owner(household_id)
    or exists (select 1 from public.household_members m
               where m.id = member_id and m.user_id = (select auth.uid()))
  );

create policy "pet_permissions: owner inserts"
  on public.pet_permissions for insert to authenticated
  with check (public.pp_is_household_owner(household_id));

create policy "pet_permissions: owner updates"
  on public.pet_permissions for update to authenticated
  using (public.pp_is_household_owner(household_id))
  with check (public.pp_is_household_owner(household_id));

create policy "pet_permissions: owner deletes"
  on public.pet_permissions for delete to authenticated
  using (public.pp_is_household_owner(household_id));

-- ── sitter_access ───────────────────────────────────────────────────────────
grant select on public.sitter_access to authenticated;
-- Creation / revocation go through server functions (Phase 5) so they are audited.

create policy "sitter_access: owner reads all, sitter reads own"
  on public.sitter_access for select to authenticated
  using (
    public.pp_is_household_owner(household_id)
    or exists (select 1 from public.household_members m
               where m.id = member_id and m.user_id = (select auth.uid()))
  );
