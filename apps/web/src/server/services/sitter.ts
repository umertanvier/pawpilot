import 'server-only';
import {
  AppError,
  localParts,
  type CareTaskDto,
  type ContactDto,
  type SitterAccessDto,
  type SitterInstructionsDto,
  type VisibleSections,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type {
  sitterAccessSchema,
  sitterAccessUpdateSchema,
  sitterInstructionsSchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';
import { notifyUser } from '../notify/engine';
import { audit } from './audit';
import { listContacts } from './contacts';
import { listMedications } from './medications';
import { requireOwner } from './members';
import { listPets } from './pets';
import { listTasks } from './tasks';

/**
 * Pet Sitter Mode (M10): a sitter is a household member whose access is a time window over
 * selected pets and sections. The database enforces the window; this file manages it and
 * builds what the sitter sees.
 */

type AccessRow = {
  id: string;
  household_id: string;
  member_id: string;
  label: string | null;
  starts_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  visible_sections: Partial<VisibleSections>;
  created_at: Date;
  member_name: string | null;
  pet_ids: string[] | null;
  has_instructions: boolean;
};

const ACCESS = (tx: Tx) => tx`
  select sa.*, coalesce(nullif(mp.display_name, ''), mp.full_name) as member_name, si.pet_ids, si.id is not null as has_instructions
    from public.sitter_access sa
    join public.household_members m on m.id = sa.member_id
    left join public.member_profiles mp on mp.id = m.user_id
    left join public.sitter_instructions si on si.sitter_access_id = sa.id`;

function dto(r: AccessRow): SitterAccessDto {
  const t = now().getTime();
  return {
    id: r.id,
    memberId: r.member_id,
    memberName: r.member_name ?? 'Sitter',
    label: r.label,
    startsAt: new Date(r.starts_at).toISOString(),
    expiresAt: new Date(r.expires_at).toISOString(),
    revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
    petIds: r.pet_ids ?? [],
    visibleSections: {
      health: Boolean(r.visible_sections?.health),
      documents: Boolean(r.visible_sections?.documents),
    },
    state: r.revoked_at
      ? 'revoked'
      : t < new Date(r.starts_at).getTime()
        ? 'upcoming'
        : t >= new Date(r.expires_at).getTime()
          ? 'ended'
          : 'active',
    hasInstructions: r.has_instructions,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function listSitterAccess(
  ctx: AuthContext,
  householdId: string,
): Promise<SitterAccessDto[]> {
  const rows = await withUser(
    ctx,
    (tx) =>
      tx<
        AccessRow[]
      >`${ACCESS(tx)} where sa.household_id = ${householdId} order by sa.starts_at desc`,
  );
  return rows.map(dto);
}

export async function getSitterAccess(ctx: AuthContext, id: string): Promise<SitterAccessDto> {
  const [r] = await withUser(ctx, (tx) => tx<AccessRow[]>`${ACCESS(tx)} where sa.id = ${id}`);
  if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that sitter access.');
  return dto(r);
}

/** Apply the sitter's pet list and visible sections to their per-pet permission rows. */
async function applySitterPermissions(
  tx: Tx,
  householdId: string,
  memberId: string,
  petIds: string[],
  sections: VisibleSections,
) {
  await tx`delete from public.pet_permissions where member_id = ${memberId} and not (pet_id = any(${petIds}))`;
  for (const petId of petIds) {
    await tx`insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_view_documents, can_complete_tasks)
             values (${householdId}, ${petId}, ${memberId}, true, ${sections.health}, ${sections.documents}, true)
             on conflict (pet_id, member_id) do update set can_view = true, can_view_health = ${sections.health}, can_view_documents = ${sections.documents},
               can_complete_tasks = true, can_edit_records = false, can_manage_documents = false, can_view_expenses = false, can_manage_expenses = false,
               can_view_insurance = false, can_manage_sharing = false, can_invite = false`;
  }
}

/** A new time window for an existing sitter member (invitations create the first one). */
export async function createSitterAccess(
  ctx: AuthContext,
  householdId: string,
  input: z.output<typeof sitterAccessSchema>,
): Promise<SitterAccessDto> {
  await requireOwner(ctx, householdId);
  const id = await withUser(ctx, async (tx) => {
    const [m] = await tx<
      { id: string; role: string }[]
    >`select id, role from public.household_members where id = ${input.memberId} and household_id = ${householdId} and status = 'active'`;
    if (!m) throw new AppError('NOT_FOUND', 'That member is no longer in the household.');
    if (m.role !== 'sitter')
      throw new AppError(
        'VALIDATION_FAILED',
        'Sitter access is for members invited as pet sitters.',
      );
    const pets = await tx<
      { id: string }[]
    >`select id from public.pets where household_id = ${householdId} and archived_at is null and id = any(${input.petIds})`;
    if (pets.length !== input.petIds.length)
      throw new AppError('VALIDATION_FAILED', 'One of those pets isn’t in this household.');
    const [overlap] = await tx<
      { id: string }[]
    >`select id from public.sitter_access where member_id = ${m.id} and revoked_at is null and expires_at > ${input.startsAt} and starts_at < ${input.expiresAt}`;
    if (overlap)
      throw new AppError(
        'CONFLICT',
        'This sitter already has access during part of that time. Change the existing access instead.',
      );
    return withService(async (s) => {
      const [sa] = await s<{ id: string }[]>`
        insert into public.sitter_access (household_id, member_id, starts_at, expires_at, visible_sections, label, created_by)
        values (${householdId}, ${m.id}, ${input.startsAt}, ${input.expiresAt}, ${s.json(input.visibleSections as never)}, ${input.label ?? null}, ${ctx.userId}) returning id`;
      await s`insert into public.sitter_instructions (household_id, sitter_access_id, pet_ids, created_by) values (${householdId}, ${sa!.id}, ${input.petIds}, ${ctx.userId})`;
      await applySitterPermissions(s, householdId, m.id, input.petIds, input.visibleSections);
      return sa!.id;
    });
  });
  return getSitterAccess(ctx, id);
}

export async function updateSitterAccess(
  ctx: AuthContext,
  id: string,
  patch: z.output<typeof sitterAccessUpdateSchema>,
): Promise<SitterAccessDto> {
  const cur = await getSitterAccess(ctx, id);
  const [row] = await withService(
    (tx) =>
      tx<
        { household_id: string; member_id: string; starts_at: Date }[]
      >`select household_id, member_id, starts_at from public.sitter_access where id = ${id}`,
  );
  if (!row) throw new AppError('NOT_FOUND');
  await requireOwner(ctx, row.household_id);
  if (cur.state === 'revoked')
    throw new AppError('VALIDATION_FAILED', 'This access was revoked. Set up a new one instead.');
  if (patch.expiresAt && Date.parse(patch.expiresAt) <= new Date(row.starts_at).getTime())
    throw new AppError('VALIDATION_FAILED', 'Access must end after it starts.');
  if (
    patch.expiresAt &&
    Date.parse(patch.expiresAt) - new Date(row.starts_at).getTime() > 90 * 86_400_000
  )
    throw new AppError('VALIDATION_FAILED', 'Sitter access can last up to 90 days.');
  const sections = patch.visibleSections ?? cur.visibleSections;
  const petIds = patch.petIds ?? cur.petIds;
  await withService(async (tx) => {
    const cols: Record<string, unknown> = {};
    if (patch.expiresAt) cols.expires_at = patch.expiresAt;
    if (patch.visibleSections) cols.visible_sections = tx.json(patch.visibleSections as never);
    if (patch.label !== undefined) cols.label = patch.label;
    if (Object.keys(cols).length)
      await tx`update public.sitter_access set ${tx(cols)} where id = ${id}`;
    if (patch.petIds)
      await tx`update public.sitter_instructions set pet_ids = ${petIds} where sitter_access_id = ${id}`;
    await applySitterPermissions(tx, row.household_id, row.member_id, petIds, sections);
  });
  await withUser(ctx, (tx) =>
    audit(tx, row.household_id, 'sitter_access.updated', 'sitter_access', id, null, {
      changed_fields: Object.keys(patch),
    }),
  );
  return getSitterAccess(ctx, id);
}

/** Immediate revoke: the sitter loses everything on their next request. */
export async function revokeSitterAccess(ctx: AuthContext, id: string): Promise<void> {
  const [row] = await withService(
    (tx) => tx<
      { household_id: string; member_id: string; user_id: string; revoked_at: Date | null }[]
    >`
    select sa.household_id, sa.member_id, m.user_id, sa.revoked_at from public.sitter_access sa join public.household_members m on m.id = sa.member_id where sa.id = ${id}`,
  );
  if (!row) throw new AppError('NOT_FOUND');
  await requireOwner(ctx, row.household_id);
  if (row.revoked_at) return;
  await withService(
    (tx) =>
      tx`update public.sitter_access set revoked_at = now(), revoked_by = ${ctx.userId} where id = ${id}`,
  );
  await withUser(ctx, (tx) =>
    audit(tx, row.household_id, 'sitter_access.updated', 'sitter_access', id, null, {
      changed_fields: ['revoked_at'],
    }),
  );
  await notifyUser(row.user_id, {
    householdId: null,
    category: 'sitter_access',
    title: 'Your sitter access has ended',
    body: 'The household owner ended your access. Thank you for looking after their pets.',
    deepLink: '/dashboard',
    dedupeKey: `sitter:${id}:revoked`,
  });
}

export async function getInstructions(
  ctx: AuthContext,
  accessId: string,
): Promise<SitterInstructionsDto> {
  const [r] = await withUser(
    ctx,
    (tx) => tx<(Record<string, string | null> & { updated_at: Date | null })[]>`
    select feeding, medication, care_notes, emergency_notes, house_notes, owner_contact, updated_at from public.sitter_instructions where sitter_access_id = ${accessId}`,
  );
  return {
    sitterAccessId: accessId,
    feeding: r?.feeding ?? null,
    medication: r?.medication ?? null,
    careNotes: r?.care_notes ?? null,
    emergencyNotes: r?.emergency_notes ?? null,
    houseNotes: r?.house_notes ?? null,
    ownerContact: r?.owner_contact ?? null,
    updatedAt: r?.updated_at ? new Date(r.updated_at).toISOString() : null,
  };
}

export async function saveInstructions(
  ctx: AuthContext,
  accessId: string,
  input: z.output<typeof sitterInstructionsSchema>,
): Promise<SitterInstructionsDto> {
  const access = await getSitterAccess(ctx, accessId);
  void access;
  const res = await withUser(
    ctx,
    (tx) => tx`
    update public.sitter_instructions
       set feeding = ${input.feeding ?? null}, medication = ${input.medication ?? null}, care_notes = ${input.careNotes ?? null},
           emergency_notes = ${input.emergencyNotes ?? null}, house_notes = ${input.houseNotes ?? null}, owner_contact = ${input.ownerContact ?? null}
     where sitter_access_id = ${accessId}`,
  );
  if (!res.count)
    throw new AppError('FORBIDDEN', 'Only the owner or family can write sitter instructions.');
  return getInstructions(ctx, accessId);
}

// ───────────────────────────── what the sitter sees ─────────────────────────────

export interface SitterOverviewDto {
  access: SitterAccessDto;
  householdName: string;
  instructions: SitterInstructionsDto;
  pets: {
    id: string;
    name: string;
    species: string;
    photoVersion: string | null;
    specialCareNotes: string | null;
    allergies: string[];
    medicalConditions: string[];
  }[];
  medications: {
    petName: string;
    name: string;
    dosageText: string;
    frequencyText: string;
    instructions: string | null;
    schedule: string | null;
  }[];
  todayTasks: CareTaskDto[];
  emergencyContacts: ContactDto[];
  vetContacts: ContactDto[];
  owner: { name: string; contact: string | null };
  today: string;
}

/** Everything a sitter needs on one screen — only while the window is open. */
export async function sitterOverview(ctx: AuthContext): Promise<SitterOverviewDto | null> {
  const [row] = await withService(
    (tx) => tx<(AccessRow & { household_name: string; owner_name: string })[]>`
    select sa.*, h.name as household_name, si.pet_ids, si.id is not null as has_instructions, null::text as member_name,
           (select coalesce(nullif(p.display_name, ''), p.full_name) from public.household_members om join public.profiles p on p.id = om.user_id
             where om.household_id = sa.household_id and om.role = 'owner' and om.status = 'active' limit 1) as owner_name
      from public.sitter_access sa
      join public.household_members m on m.id = sa.member_id and m.user_id = ${ctx.userId} and m.status = 'active'
      join public.households h on h.id = sa.household_id
      left join public.sitter_instructions si on si.sitter_access_id = sa.id
     where sa.revoked_at is null and now() >= sa.starts_at and now() < sa.expires_at
     order by sa.expires_at limit 1`,
  );
  if (!row) return null;
  const access = dto({ ...row, member_name: 'You' });
  const [pets, instructions, tasks, contacts, meds] = await Promise.all([
    listPets(ctx),
    getInstructions(ctx, row.id),
    listTasks(ctx, { householdId: row.household_id }),
    listContacts(ctx),
    access.visibleSections.health
      ? listMedications(ctx, { status: 'active' })
      : Promise.resolve([]),
  ]);
  const [h] = await withService(
    (tx) =>
      tx<
        { timezone: string }[]
      >`select timezone from public.households where id = ${row.household_id}`,
  );
  const today = localParts(now(), h?.timezone ?? 'America/New_York').date;
  const visiblePets = pets.filter((p) => (row.pet_ids ?? []).includes(p.id));
  return {
    access,
    householdName: row.household_name,
    instructions,
    pets: visiblePets.map((p) => ({
      id: p.id,
      name: p.name,
      species: p.species,
      photoVersion: p.photoVersion,
      specialCareNotes: p.specialCareNotes ?? null,
      allergies: p.allergies ?? [],
      medicalConditions: p.medicalConditions ?? [],
    })),
    medications: meds
      .filter((m) => visiblePets.some((p) => p.id === m.petId))
      .map((m) => ({
        petName: m.petName,
        name: m.name,
        dosageText: m.dosageText,
        frequencyText: m.frequencyText,
        instructions: m.instructions,
        schedule: m.schedule ? `${m.schedule.description}` : null,
      })),
    todayTasks: tasks.filter(
      (t) => t.active && t.nextDue && localParts(new Date(t.nextDue), t.timezone).date <= today,
    ),
    emergencyContacts: contacts.filter(
      (c) => c.kind === 'emergency_vet' || c.kind === 'emergency_person',
    ),
    vetContacts: contacts.filter((c) => c.kind === 'vet_clinic' || c.kind === 'pharmacy'),
    owner: { name: row.owner_name ?? 'Owner', contact: instructions.ownerContact },
    today,
  };
}

/** Scheduler step: tell owners when sitter access begins and ends, and record the audit entries. */
export async function processSitterWindows(): Promise<{ started: number; ended: number }> {
  const t = now();
  const started = await withService(
    (tx) => tx<{ id: string; household_id: string; user_id: string; name: string | null }[]>`
    update public.sitter_access sa set started_notified_at = ${t}
      from public.household_members m left join public.profiles p on p.id = m.user_id
     where m.id = sa.member_id and sa.started_notified_at is null and sa.revoked_at is null and sa.starts_at <= ${t} and sa.expires_at > ${t}
     returning sa.id, sa.household_id, m.user_id, coalesce(nullif(p.display_name, ''), p.full_name) as name`,
  );
  const ended = await withService(
    (tx) => tx<{ id: string; household_id: string; user_id: string; name: string | null }[]>`
    update public.sitter_access sa set ended_notified_at = ${t}, expired_processed_at = coalesce(expired_processed_at, ${t})
      from public.household_members m left join public.profiles p on p.id = m.user_id
     where m.id = sa.member_id and sa.ended_notified_at is null and sa.revoked_at is null and sa.expires_at <= ${t} and sa.expires_at > ${new Date(t.getTime() - 7 * 86_400_000)}
     returning sa.id, sa.household_id, m.user_id, coalesce(nullif(p.display_name, ''), p.full_name) as name`,
  );
  for (const list of [started, ended]) {
    const kind = list === started ? 'started' : 'ended';
    for (const s of list) {
      const owners = await withService(
        (tx) =>
          tx<
            { user_id: string }[]
          >`select user_id from public.household_members where household_id = ${s.household_id} and role = 'owner' and status = 'active'`,
      );
      for (const o of owners)
        await notifyUser(o.user_id, {
          householdId: s.household_id,
          category: 'sitter_access',
          title:
            kind === 'started'
              ? `${s.name ?? 'Your sitter'}’s access has started`
              : `${s.name ?? 'Your sitter'}’s access has ended`,
          body:
            kind === 'started'
              ? 'They can now see the pets and instructions you chose.'
              : 'They can no longer see anything in your household.',
          deepLink: '/family/sitter',
          entityType: 'sitter_access',
          entityId: s.id,
          dedupeKey: `sitter:${s.id}:${kind}`,
        });
      await withService(
        (tx) =>
          tx`select public.pp_audit(${s.household_id}, ${`sitter_access.${kind}`}, 'sitter_access', ${s.id}, null, '{}'::jsonb)`,
      ).catch(() => {});
      if (kind === 'ended')
        await notifyUser(s.user_id, {
          householdId: null,
          category: 'sitter_access',
          title: 'Your sitter access has ended',
          body: 'Thanks for looking after the pets. The household owner can set up a new window if needed.',
          deepLink: '/dashboard',
          dedupeKey: `sitter:${s.id}:ended:sitter`,
        });
    }
  }
  return { started: started.length, ended: ended.length };
}
