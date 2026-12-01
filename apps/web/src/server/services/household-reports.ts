import 'server-only';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  AppError,
  HANDOVER_SECTIONS,
  HANDOVER_SECTION_LABEL,
  ROLE_LABELS,
  TASK_TYPE_LABEL,
  describeActivity,
  formatDateUS,
  formatTimeOfDay,
  localParts,
  type ActivityEntryDto,
  type HandoverReportDto,
  type HandoverSection,
  type HouseholdRole,
  type MatrixRowDto,
  type ResponsibilityMatrixDto,
  type ReportContent,
  type ShareLinkDto,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type {
  activityQuerySchema,
  handoverSchema,
  handoverUpdateSchema,
  shareLinkCreateSchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';
import { env } from '../env';
import { audit } from './audit';
import { listAppointments, listPreventive } from './care';
import { listContacts } from './contacts';
import { listMedications } from './medications';
import { listMembers, myRole } from './members';
import { listPets } from './pets';
import { listSitterAccess } from './sitter';
import { listTasks } from './tasks';

/**
 * Responsibility matrix (M16), handover reports (M18) with share links (M14-style infrastructure),
 * and the activity feed (M22) read from the audit log under RLS.
 */

// ───────────────────────────── responsibility matrix ─────────────────────────────

export async function responsibilityMatrix(
  ctx: AuthContext,
  householdId: string,
  petId?: string,
): Promise<ResponsibilityMatrixDto> {
  const role = await myRole(ctx, householdId);
  if (!role) throw new AppError('NOT_FOUND', 'We couldn’t find that household.');
  const [members, tasks, pets, meds, appts, sitters] = await Promise.all([
    listMembers(ctx, householdId),
    listTasks(ctx, { householdId, petId }),
    listPets(ctx),
    listMedications(ctx, { petId, status: 'active' }),
    listAppointments(ctx, { petId, upcoming: true }),
    listSitterAccess(ctx, householdId),
  ]);
  const active = members.filter(
    (m) =>
      m.role !== 'sitter' ||
      sitters.some((s) => s.memberId === m.id && (s.state === 'active' || s.state === 'upcoming')),
  );
  const t = now();
  const rows: MatrixRowDto[] = [];
  for (const task of tasks) {
    const cells = active.map((m) => {
      const assigned = task.assignees.some((a) => a.memberId === m.id);
      return {
        memberId: m.id,
        count: assigned ? 1 : 0,
        overdue: assigned && task.nextDue && new Date(task.nextDue) < t ? 1 : 0,
      };
    });
    const n = task.assignees.length;
    rows.push({
      key: `task:${task.id}`,
      responsibility: `${TASK_TYPE_LABEL[task.taskType]} · ${task.title}`,
      petId: task.petId,
      petName: task.petName,
      kind: 'task',
      frequency: task.recurrenceText + (task.time ? ` at ${formatTimeOfDay(task.time)}` : ''),
      nextDue: task.nextDue,
      nextStatus: task.nextDueStatus,
      cells,
      unassigned: n === 0,
      overlapping: n > 1,
      link: `/family/tasks?task=${task.id}`,
    });
  }
  // Medications and preventive care are everyone-with-permission responsibilities unless a task exists for them.
  for (const m of meds) {
    if (!m.schedule) continue;
    const covered = tasks.some(
      (x) =>
        x.taskType === 'medication' &&
        x.petId === m.petId &&
        x.title.toLowerCase().includes(m.name.toLowerCase()),
    );
    if (covered) continue;
    const who = active.filter(
      (mb) =>
        mb.role === 'owner' ||
        mb.pets.some(
          (p) => p.petId === m.petId && p.permissions.complete_tasks && p.permissions.view_health,
        ),
    );
    rows.push({
      key: `med:${m.id}`,
      responsibility: `Medication · ${m.name}`,
      petId: m.petId,
      petName: m.petName,
      kind: 'medication',
      frequency: m.schedule.description,
      nextDue: m.nextDose,
      nextStatus: null,
      cells: active.map((mb) => ({
        memberId: mb.id,
        count: who.some((w) => w.id === mb.id) ? 1 : 0,
        overdue: 0,
      })),
      unassigned: who.length === 0,
      overlapping: false,
      link: m.petId ? `/pets/${m.petId}/health/medications/${m.id}` : null,
    });
  }
  const prev = petId
    ? await listPreventive(ctx, petId)
    : (
        await Promise.all(
          pets.filter((p) => p.permissions.viewHealth).map((p) => listPreventive(ctx, p.id)),
        )
      ).flat();
  for (const c of prev) {
    if (!c.active) continue;
    const who = active.filter(
      (mb) =>
        mb.role === 'owner' ||
        mb.pets.some(
          (p) => p.petId === c.petId && p.permissions.complete_tasks && p.permissions.view_health,
        ),
    );
    rows.push({
      key: `prev:${c.id}`,
      responsibility: `Preventive care · ${c.title}`,
      petId: c.petId,
      petName: pets.find((p) => p.id === c.petId)?.name ?? null,
      kind: 'preventive',
      frequency: c.recurrenceText,
      nextDue: c.nextDueOn,
      nextStatus: c.dueStatus,
      cells: active.map((mb) => ({
        memberId: mb.id,
        count: who.some((w) => w.id === mb.id) ? 1 : 0,
        overdue: c.dueStatus === 'overdue' ? 1 : 0,
      })),
      unassigned: who.length === 0,
      overlapping: false,
      link: `/pets/${c.petId}/health?tab=preventive`,
    });
  }
  for (const a of appts) {
    const covered = tasks.some(
      (x) => x.taskType === 'appointment' && x.petId === a.petId && x.startDate === a.localDate,
    );
    if (covered) continue;
    const who = active.filter((mb) => mb.role === 'owner' || mb.role === 'family');
    rows.push({
      key: `appt:${a.id}`,
      responsibility: `Appointment · ${a.title}`,
      petId: a.petId,
      petName: a.petName,
      kind: 'appointment',
      frequency: `${formatDateUS(a.localDate)} at ${formatTimeOfDay(a.localTime)}`,
      nextDue: a.startsAt,
      nextStatus: a.status,
      cells: active.map((mb) => ({
        memberId: mb.id,
        count: who.some((w) => w.id === mb.id) ? 1 : 0,
        overdue: 0,
      })),
      unassigned: false,
      overlapping: false,
      link: `/calendar?date=${a.localDate}`,
    });
  }
  rows.sort(
    (a, b) =>
      Number(b.unassigned) - Number(a.unassigned) ||
      (a.nextDue ?? '9').localeCompare(b.nextDue ?? '9'),
  );
  return {
    members: active.map((m) => ({
      memberId: m.id,
      name: m.isYou ? `${m.name} (you)` : m.name,
      role: m.role,
      isSitter: m.role === 'sitter',
    })),
    rows,
    unassignedCount: rows.filter((r) => r.unassigned).length,
    overlapCount: rows.filter((r) => r.overlapping).length,
  };
}

// ───────────────────────────── handover reports ─────────────────────────────

type ReportRow = {
  id: string;
  household_id: string;
  title: string;
  pet_ids: string[];
  sections: Record<string, { included?: boolean; text?: string | null }>;
  sitter_access_id: string | null;
  valid_from: string | null;
  valid_until: string | null;
  created_at: Date;
  updated_at: Date;
};

async function requireFamily(ctx: AuthContext, householdId: string) {
  const role = await myRole(ctx, householdId);
  if (role !== 'owner' && role !== 'family')
    throw new AppError(
      'FORBIDDEN',
      'Only the owner or family members can work on handover reports.',
    );
}

async function reportDto(tx: Tx, r: ReportRow): Promise<HandoverReportDto> {
  const pets = await tx<
    { id: string; name: string }[]
  >`select id, name from public.pets where id = any(${r.pet_ids})`;
  const links = await tx<
    LinkRow[]
  >`select * from public.share_links where kind = 'handover_report' and subject_id = ${r.id} order by created_at desc`;
  const sections: HandoverReportDto['sections'] = {};
  for (const k of HANDOVER_SECTIONS) {
    const s = r.sections?.[k];
    sections[k] = { included: s?.included ?? true, text: s?.text ?? null };
  }
  return {
    id: r.id,
    title: r.title,
    petIds: r.pet_ids,
    petNames: r.pet_ids.map((id) => pets.find((p) => p.id === id)?.name ?? 'Pet'),
    sections,
    sitterAccessId: r.sitter_access_id,
    validFrom: r.valid_from,
    validUntil: r.valid_until,
    updatedAt: new Date(r.updated_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
    shareLinks: links.map(linkDto),
  };
}

export async function listReports(
  ctx: AuthContext,
  householdId: string,
): Promise<HandoverReportDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<
      ReportRow[]
    >`select * from public.care_handover_reports where household_id = ${householdId} order by updated_at desc`;
    return Promise.all(rows.map((r) => reportDto(tx, r)));
  });
}

export async function getReport(ctx: AuthContext, id: string): Promise<HandoverReportDto> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<ReportRow[]>`select * from public.care_handover_reports where id = ${id}`;
    if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that report.');
    return reportDto(tx, r);
  });
}

export async function createReport(
  ctx: AuthContext,
  householdId: string,
  input: z.output<typeof handoverSchema>,
): Promise<HandoverReportDto> {
  await requireFamily(ctx, householdId);
  const id = await withUser(ctx, async (tx) => {
    const pets = await tx<
      { id: string }[]
    >`select id from public.pets where household_id = ${householdId} and id = any(${input.petIds})`;
    if (pets.length !== input.petIds.length)
      throw new AppError('VALIDATION_FAILED', 'One of those pets isn’t in this household.');
    const [r] = await tx<{ id: string }[]>`
      insert into public.care_handover_reports (household_id, title, pet_ids, sections, sitter_access_id, valid_from, valid_until)
      values (${householdId}, ${input.title}, ${input.petIds}, ${tx.json(input.sections as never)}, ${input.sitterAccessId}, ${input.validFrom}, ${input.validUntil}) returning id`;
    return r!.id;
  });
  return getReport(ctx, id);
}

export async function updateReport(
  ctx: AuthContext,
  id: string,
  patch: z.output<typeof handoverUpdateSchema>,
): Promise<HandoverReportDto> {
  const cols: Record<string, unknown> = {};
  await withUser(ctx, async (tx) => {
    if (patch.title !== undefined) cols.title = patch.title;
    if (patch.petIds !== undefined) cols.pet_ids = patch.petIds;
    if (patch.sections !== undefined) cols.sections = tx.json(patch.sections as never);
    if (patch.sitterAccessId !== undefined) cols.sitter_access_id = patch.sitterAccessId;
    if (patch.validFrom !== undefined) cols.valid_from = patch.validFrom;
    if (patch.validUntil !== undefined) cols.valid_until = patch.validUntil;
    if (!Object.keys(cols).length) return;
    const res = await tx`update public.care_handover_reports set ${tx(cols)} where id = ${id}`;
    if (!res.count) throw new AppError('NOT_FOUND', 'We couldn’t find that report.');
  });
  return getReport(ctx, id);
}

export async function deleteReport(ctx: AuthContext, id: string): Promise<void> {
  const res = await withUser(
    ctx,
    (tx) => tx`delete from public.care_handover_reports where id = ${id}`,
  );
  if (!res.count) throw new AppError('NOT_FOUND');
  await withService(
    (tx) =>
      tx`update public.share_links set revoked_at = coalesce(revoked_at, now()) where kind = 'handover_report' and subject_id = ${id}`,
  );
}

/** The report's content, assembled from live data plus the owner's edits — what the viewer sees. */
export interface HandoverContent {
  title: string;
  householdName: string;
  validFrom: string | null;
  validUntil: string | null;
  generatedAt: string;
  pets: {
    name: string;
    species: string;
    breed: string | null;
    sex: string | null;
    notes: string | null;
    allergies: string[];
    conditions: string[];
    microchip: string | null;
  }[];
  sections: { key: HandoverSection; label: string; text: string | null; items: string[] }[];
}

export async function buildHandoverContent(ctx: AuthContext, id: string): Promise<HandoverContent> {
  const report = await getReport(ctx, id);
  const [h] = await withService(
    (tx) =>
      tx<
        { name: string; timezone: string }[]
      >`select h.name, h.timezone from public.households h join public.care_handover_reports r on r.household_id = h.id where r.id = ${id}`,
  );
  const householdId = (
    await withService(
      (tx) =>
        tx<
          { household_id: string }[]
        >`select household_id from public.care_handover_reports where id = ${id}`,
    )
  )[0]!.household_id;
  const [pets, contacts, meds, appts, tasks, members] = await Promise.all([
    listPets(ctx),
    listContacts(ctx),
    listMedications(ctx, { status: 'active' }),
    listAppointments(ctx, { upcoming: true }),
    listTasks(ctx, { householdId }),
    listMembers(ctx, householdId),
  ]);
  const mine = pets.filter((p) => report.petIds.includes(p.id));
  const petName = (petId: string | null) =>
    petId ? (mine.find((p) => p.id === petId)?.name ?? null) : 'All pets';
  const instructions = report.sitterAccessId
    ? (await import('./sitter')).getInstructions(ctx, report.sitterAccessId)
    : Promise.resolve(null);
  const ins = await instructions;
  const tz = h?.timezone ?? 'America/New_York';
  const items: Record<HandoverSection, string[]> = {
    profile: mine.map(
      (p) =>
        `${p.name} — ${p.species}${p.breed ? `, ${p.breed}` : ''}${p.specialCareNotes ? `. ${p.specialCareNotes}` : ''}`,
    ),
    feeding: ins?.feeding
      ? [ins.feeding]
      : tasks
          .filter(
            (t) =>
              t.taskType === 'feeding' && t.active && (!t.petId || report.petIds.includes(t.petId)),
          )
          .map(
            (t) =>
              `${t.title}${t.petName ? ` (${t.petName})` : ''} — ${t.recurrenceText}${t.time ? ` at ${formatTimeOfDay(t.time)}` : ''}${t.instructions ? `. ${t.instructions}` : ''}`,
          ),
    medications: [
      ...(ins?.medication ? [ins.medication] : []),
      ...meds
        .filter((m) => report.petIds.includes(m.petId))
        .map(
          (m) =>
            `${m.petName}: ${m.name} — ${m.dosageText}, ${m.frequencyText}${m.schedule ? ` (${m.schedule.description})` : ''}${m.instructions ? `. ${m.instructions}` : ''}`,
        ),
    ],
    schedule: tasks
      .filter(
        (t) =>
          t.active && t.taskType !== 'feeding' && (!t.petId || report.petIds.includes(t.petId)),
      )
      .map(
        (t) =>
          `${t.title}${t.petName ? ` (${t.petName})` : ''} — ${t.recurrenceText}${t.time ? ` at ${formatTimeOfDay(t.time)}` : ''}${t.assignees.length ? ` · ${t.assignees.map((a) => a.name).join(', ')}` : ''}`,
      ),
    health: mine.flatMap((p) => [
      ...(p.allergies?.length ? [`${p.name} — allergies: ${p.allergies.join(', ')}`] : []),
      ...(p.medicalConditions?.length
        ? [`${p.name} — conditions: ${p.medicalConditions.join(', ')}`]
        : []),
    ]),
    emergency: [
      ...(ins?.emergencyNotes ? [ins.emergencyNotes] : []),
      ...contacts
        .filter((c) => c.kind === 'emergency_vet' || c.kind === 'emergency_person')
        .map(
          (c) => `${c.name}${c.phone ? ` — ${c.phone}` : ''}${c.address ? `, ${c.address}` : ''}`,
        ),
      ...(ins?.ownerContact ? [`Owner: ${ins.ownerContact}`] : []),
    ],
    vet: contacts
      .filter((c) => c.kind === 'vet_clinic')
      .map((c) => `${c.name}${c.phone ? ` — ${c.phone}` : ''}${c.address ? `, ${c.address}` : ''}`),
    appointments: appts
      .filter((a) => report.petIds.includes(a.petId) && a.status === 'scheduled')
      .map(
        (a) =>
          `${formatDateUS(a.localDate)} at ${formatTimeOfDay(a.localTime)} — ${a.title} (${a.petName})${a.location ? `, ${a.location}` : ''}`,
      ),
    responsibilities: tasks
      .filter(
        (t) => t.active && t.assignees.length && (!t.petId || report.petIds.includes(t.petId)),
      )
      .map(
        (t) =>
          `${t.assignees.map((a) => a.name).join(' & ')}: ${t.title}${t.petName ? ` (${t.petName})` : ''}`,
      )
      .concat(
        members
          .filter((m) => m.role !== 'sitter')
          .map((m) => `${m.name} — ${ROLE_LABELS[m.role as HouseholdRole]}`),
      ),
    notes: ins?.houseNotes ? [ins.houseNotes] : [],
  };
  void petName;
  return {
    title: report.title,
    householdName: h?.name ?? 'Household',
    validFrom: report.validFrom,
    validUntil: report.validUntil,
    generatedAt: `${formatDateUS(localParts(now(), tz).date)} ${formatTimeOfDay(localParts(now(), tz).time)}`,
    pets: mine.map((p) => ({
      name: p.name,
      species: p.species,
      breed: p.breed ?? null,
      sex: p.sex ?? null,
      notes: p.specialCareNotes ?? null,
      allergies: p.allergies ?? [],
      conditions: p.medicalConditions ?? [],
      microchip: p.microchipNumber ?? null,
    })),
    sections: HANDOVER_SECTIONS.filter((k) => report.sections[k]?.included !== false).map((k) => ({
      key: k,
      label: HANDOVER_SECTION_LABEL[k],
      text: report.sections[k]?.text ?? null,
      items: items[k],
    })),
  };
}

// ───────────────────────────── share links ─────────────────────────────

type LinkRow = {
  id: string;
  household_id: string;
  kind: string;
  subject_id: string;
  token_hash: string;
  passcode_hash: string | null;
  snapshot: HandoverContent | ReportContent;
  allow_downloads: boolean;
  expires_at: Date;
  revoked_at: Date | null;
  access_count: number;
  last_accessed_at: Date | null;
  created_at: Date;
  created_by: string | null;
};
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export function hashPasscode(p: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(p.normalize('NFKC'), salt, 32).toString('hex')}`;
}
function checkPasscode(stored: string, p: string): boolean {
  const [salt, hash] = stored.split(':');
  const got = scryptSync(p.normalize('NFKC'), salt!, 32);
  return timingSafeEqual(got, Buffer.from(hash!, 'hex'));
}
const linkDto = (l: LinkRow): ShareLinkDto => ({
  id: l.id,
  kind: l.kind,
  subjectId: l.subject_id,
  expiresAt: new Date(l.expires_at).toISOString(),
  revokedAt: l.revoked_at ? new Date(l.revoked_at).toISOString() : null,
  hasPasscode: Boolean(l.passcode_hash),
  allowDownloads: l.allow_downloads,
  accessCount: l.access_count,
  lastAccessedAt: l.last_accessed_at ? new Date(l.last_accessed_at).toISOString() : null,
  createdAt: new Date(l.created_at).toISOString(),
});

/** A frozen copy of the report is shared — later edits don't leak; the link can be turned off any time. */
export async function createShareLink(
  ctx: AuthContext,
  reportId: string,
  input: z.output<typeof shareLinkCreateSchema>,
): Promise<ShareLinkDto> {
  const [r] = await withUser(
    ctx,
    (tx) =>
      tx<
        { household_id: string }[]
      >`select household_id from public.care_handover_reports where id = ${reportId}`,
  );
  if (!r) throw new AppError('NOT_FOUND');
  const role = await myRole(ctx, r.household_id);
  if (role !== 'owner') {
    const [ok] = await withUser(
      ctx,
      (tx) => tx<{ ok: boolean }[]>`
      select bool_and(public.pp_has_pet_perm(p, 'manage_sharing')) as ok from unnest((select pet_ids from public.care_handover_reports where id = ${reportId})) p`,
    );
    if (!ok?.ok)
      throw new AppError(
        'FORBIDDEN',
        'Only the owner, or someone allowed to share every pet in the report, can make a link.',
      );
  }
  const content = await buildHandoverContent(ctx, reportId);
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now().getTime() + input.expiresInDays * 86_400_000);
  const [l] = await withService(
    (tx) => tx<LinkRow[]>`
    insert into public.share_links (household_id, kind, subject_id, token_hash, passcode_hash, snapshot, allow_downloads, expires_at, created_by)
    values (${r.household_id}, 'handover_report', ${reportId}, ${hashToken(token)}, ${input.passcode ? hashPasscode(input.passcode) : null},
            ${tx.json(content as never)}, ${input.allowDownloads}, ${expiresAt}, ${ctx.userId}) returning *`,
  );
  await withUser(ctx, (tx) =>
    audit(tx, r.household_id, 'share_link.created', 'share_link', l!.id, null, {
      kind: 'handover_report',
      expires_in_days: input.expiresInDays,
    }),
  );
  return { ...linkDto(l!), url: `${env.appBaseUrl}/share/${token}` };
}

export async function revokeShareLink(ctx: AuthContext, id: string): Promise<void> {
  const [l] = await withUser(
    ctx,
    (tx) =>
      tx<{ household_id: string }[]>`select household_id from public.share_links where id = ${id}`,
  );
  if (!l) throw new AppError('NOT_FOUND');
  const res = await withService(
    (tx) =>
      tx`update public.share_links set revoked_at = now(), revoked_by = ${ctx.userId} where id = ${id} and revoked_at is null`,
  );
  if (!res.count) return;
  await withUser(ctx, (tx) =>
    audit(tx, l.household_id, 'share_link.updated', 'share_link', id, null, {
      changed_fields: ['revoked_at'],
    }),
  );
}

export type ShareView =
  | {
      state: 'ok';
      kind: string;
      content: HandoverContent | ReportContent;
      allowDownloads: boolean;
      expiresAt: string;
      /** Server use only (document downloads); stripped before the response. */
      linkId: string;
    }
  | { state: 'passcode'; wrong: boolean }
  | { state: 'gone' };

/** The public page. Rate-limited by the route; every view is logged with a truncated IP. */
export async function viewShareLink(
  token: string,
  passcode: string | undefined,
  meta: { ip: string | null; userAgent: string | null },
): Promise<ShareView> {
  const log = (id: string | null, outcome: string) =>
    id
      ? withService(
          (tx) =>
            tx`insert into public.share_link_accesses (share_link_id, ip_prefix, user_agent, outcome) values (${id}, ${meta.ip}, ${meta.userAgent?.slice(0, 120) ?? null}, ${outcome})`,
        )
      : Promise.resolve();
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) return { state: 'gone' };
  const [l] = await withService(
    (tx) => tx<LinkRow[]>`select * from public.share_links where token_hash = ${hashToken(token)}`,
  );
  if (!l) return { state: 'gone' };
  if (l.revoked_at) {
    await log(l.id, 'revoked');
    return { state: 'gone' };
  }
  if (new Date(l.expires_at) <= now()) {
    await log(l.id, 'expired');
    return { state: 'gone' };
  }
  if (l.passcode_hash) {
    if (!passcode) return { state: 'passcode', wrong: false };
    if (!checkPasscode(l.passcode_hash, passcode)) {
      await log(l.id, 'bad_passcode');
      return { state: 'passcode', wrong: true };
    }
  }
  await withService(
    (tx) =>
      tx`update public.share_links set access_count = access_count + 1, last_accessed_at = now() where id = ${l.id}`,
  );
  await log(l.id, 'ok');
  return {
    state: 'ok',
    kind: l.kind,
    linkId: l.id,
    content: l.allow_downloads
      ? l.snapshot
      : ({ ...l.snapshot, documents: [] } as typeof l.snapshot),
    allowDownloads: l.allow_downloads,
    expiresAt: new Date(l.expires_at).toISOString(),
  };
}

// ───────────────────────────── activity feed ─────────────────────────────

export async function activityFeed(
  ctx: AuthContext,
  householdId: string,
  q: z.output<typeof activityQuerySchema>,
): Promise<{ items: ActivityEntryDto[]; nextBefore: string | null }> {
  const role = await myRole(ctx, householdId);
  if (!role) throw new AppError('NOT_FOUND', 'We couldn’t find that household.');
  const rows = await withUser(
    ctx,
    (tx) => tx<
      {
        id: string;
        created_at: Date;
        actor_label: string;
        action: string;
        entity_type: string;
        entity_id: string | null;
        pet_id: string | null;
        pet_name: string | null;
        details: Record<string, unknown>;
      }[]
    >`
    select a.id::text, a.created_at, coalesce(nullif(mp.display_name, ''), mp.full_name, a.actor_label) as actor_label, a.action, a.entity_type, a.entity_id, a.pet_id, p.name as pet_name, a.details
      from public.audit_logs a
      left join public.pets p on p.id = a.pet_id
      left join public.member_profiles mp on mp.id = a.actor_id
     where a.household_id = ${householdId}
       and a.action not like 'ai.%' and a.entity_type not in ('upload_session', 'assistant_message')
       ${q.petId ? tx`and a.pet_id = ${q.petId}` : tx``}
       ${q.actorId ? tx`and a.actor_id = ${q.actorId}` : tx``}
       ${q.action ? tx`and a.action like ${q.action + '%'}` : tx``}
       ${q.from ? tx`and a.created_at >= ${q.from}::date` : tx``}
       ${q.to ? tx`and a.created_at < (${q.to}::date + 1)` : tx``}
       ${q.before ? tx`and a.created_at < ${new Date(q.before)}` : tx``}
     order by a.created_at desc limit ${q.limit + 1}`,
  );
  const page = rows.slice(0, q.limit);
  return {
    items: page.map((r) => ({
      id: r.id,
      at: new Date(r.created_at).toISOString(),
      actor: r.actor_label,
      action: r.action,
      text: describeActivity(r.action, r.entity_type, r.details ?? {}, r.pet_name),
      entityType: r.entity_type,
      entityId: r.entity_id,
      petId: r.pet_id,
      petName: r.pet_name,
      details: r.details ?? {},
    })),
    nextBefore:
      rows.length > q.limit ? new Date(page[page.length - 1]!.created_at).toISOString() : null,
  };
}
