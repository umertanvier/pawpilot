import 'server-only';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import {
  AppError,
  DEFAULT_PREP_SECTIONS,
  HEALTH_RECORD_TYPE_LABEL,
  NEUTER_LABEL,
  PASSPORT_SECTIONS,
  PASSPORT_SECTION_LABEL,
  PREP_SECTIONS,
  PREP_SECTION_LABEL,
  REPORT_KIND_LABEL,
  REPORT_NOTICE,
  SEX_LABEL,
  SPECIES_LABEL,
  formatAge,
  formatDateUS,
  todayIn,
  type CardDto,
  type ContactDto,
  type LostPackDto,
  type PassportDto,
  type PassportSection,
  type PetDto,
  type PrepDto,
  type PrepSection,
  type ReportContent,
  type ReportDocumentRef,
  type ReportKind,
  type ReportSection,
  type ShareLinkSummary,
  type cardUpdateSchema,
  type lostPackUpdateSchema,
  type passportUpdateSchema,
  type prepCreateSchema,
  type prepUpdateSchema,
  type reportShareSchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';
import { env } from '../env';
import { fileStore } from '../storage';
import { requireRecentReauth } from './account';
import { audit } from './audit';
import { listAppointments, listVaccinations } from './care';
import { listContacts } from './contacts';
import { timeline } from './health';
import { hashPasscode, hashToken } from './household-reports';
import { listMedications } from './medications';
import { requireFeature, planFeature } from './money-common';
import { getPet, listWeights } from './pets';

/**
 * Phase 7 reports: Vet Visit Prep (M13), Pet Health Passport (M14), Emergency Pet Card (M15) and
 * the Lost Pet information pack (M23). Each report is assembled on request from live data the
 * person is allowed to see, then shown, printed (PDF), saved as an image (card) or frozen into a
 * share link. Nothing here is public until the person makes a link.
 */

// ───────────────────────────── shared helpers ─────────────────────────────

const PLUS_REPORTS =
  'Downloading and sharing the Health Passport is part of the Plus and Family plans.';
const PLUS_PREP = 'Vet Visit Prep is part of the Plus and Family plans.';

type HouseholdInfo = { id: string; timezone: string; ownerId: string; role: string | null };

async function householdOf(ctx: AuthContext, pet: PetDto): Promise<HouseholdInfo> {
  const [h] = await withUser(
    ctx,
    (tx) => tx<{ id: string; timezone: string; owner_id: string; role: string | null }[]>`
      select h.id, h.timezone, h.owner_id,
             (select m.role::text from public.household_members m
               where m.household_id = h.id and m.user_id = ${ctx.userId} and m.status = 'active') as role
        from public.households h where h.id = ${pet.householdId}`,
  );
  if (!h) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
  return { id: h.id, timezone: h.timezone, ownerId: h.owner_id, role: h.role };
}

async function canSharePet(ctx: AuthContext, h: HouseholdInfo, petId: string): Promise<boolean> {
  if (h.role === 'owner') return true;
  const [r] = await withUser(
    ctx,
    (tx) => tx<{ ok: boolean }[]>`select public.pp_has_pet_perm(${petId}, 'manage_sharing') as ok`,
  );
  return Boolean(r?.ok);
}

/** The household owner's name, phone and email — shown only where the owner chose to show them. */
async function ownerContact(householdId: string) {
  const [o] = await withService(
    (tx) => tx<{ name: string; phone: string | null; email: string }[]>`
      select coalesce(nullif(p.display_name, ''), nullif(p.full_name, ''), 'Owner') as name, p.phone, p.email::text as email
        from public.households h join public.profiles p on p.id = h.owner_id where h.id = ${householdId}`,
  );
  return o ?? { name: 'Owner', phone: null, email: '' };
}

/** The pet's photo as a small JPEG data URL (read only after the caller passed a visibility check). */
async function petPhotoDataUrl(petId: string, width: number): Promise<string | null> {
  const [p] = await withService(
    (tx) =>
      tx<{ photo_path: string | null }[]>`select photo_path from public.pets where id = ${petId}`,
  );
  if (!p?.photo_path) return null;
  const big = width > 256;
  const bytes = await fileStore().get('pet-photos', `${p.photo_path}-${big ? 1024 : 256}.jpg`);
  if (!bytes) return null;
  const out = await sharp(bytes)
    .resize({ width, height: width, fit: 'cover' })
    .jpeg({ quality: 78 })
    .toBuffer();
  return `data:image/jpeg;base64,${out.toString('base64')}`;
}

const contactLine = (c: ContactDto | null) =>
  c
    ? [
        c.organization ? `${c.name} (${c.organization})` : c.name,
        c.phone,
        c.afterHoursPhone ? `after hours ${c.afterHoursPhone}` : null,
        c.address,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

function profileItems(pet: PetDto, today: string, opts: { microchip?: boolean } = {}): string[] {
  const age = formatAge(pet, today);
  return [
    `${SPECIES_LABEL[pet.species]}${pet.breed ? ` · ${pet.breed}` : ''}`,
    pet.sex !== 'unknown' || pet.neuterStatus !== 'unknown'
      ? [
          pet.sex !== 'unknown' ? SEX_LABEL[pet.sex] : null,
          pet.neuterStatus !== 'unknown' ? NEUTER_LABEL[pet.neuterStatus] : null,
        ]
          .filter(Boolean)
          .join(', ')
      : null,
    age ? `Age: ${age}${pet.dateOfBirth ? ` (born ${formatDateUS(pet.dateOfBirth)})` : ''}` : null,
    pet.color ? `Color: ${pet.color}` : null,
    pet.identifyingFeatures ? `Markings: ${pet.identifyingFeatures}` : null,
    opts.microchip !== false && pet.microchipNumber ? `Microchip: ${pet.microchipNumber}` : null,
    pet.latestWeight
      ? `Weight: ${pet.latestWeight.weight} ${pet.latestWeight.unit} (${formatDateUS(pet.latestWeight.measuredOn)})`
      : null,
  ].filter((x): x is string => Boolean(x));
}

/** Documents of this pet the caller may see (RLS), in the order chosen. */
async function visibleDocs(
  ctx: AuthContext,
  petId: string,
  ids: string[],
): Promise<ReportDocumentRef[]> {
  if (!ids.length) return [];
  const rows = await withUser(
    ctx,
    (tx) => tx<{ id: string; title: string; document_date: string | null; mime_type: string }[]>`
      select id, title, document_date::text, mime_type from public.pet_documents
       where id = any(${ids}) and pet_id = ${petId} and archived_at is null`,
  );
  return ids
    .map((id) => rows.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({ id: r.id, title: r.title, date: r.document_date, mimeType: r.mime_type }));
}

const docLine = (d: ReportDocumentRef) => `${d.title}${d.date ? ` (${formatDateUS(d.date)})` : ''}`;

// ───────────────────────────── share links ─────────────────────────────

type LinkRow = {
  id: string;
  household_id: string;
  kind: string;
  subject_id: string;
  passcode_hash: string | null;
  allow_downloads: boolean;
  expires_at: Date;
  revoked_at: Date | null;
  access_count: number;
  last_accessed_at: Date | null;
  created_at: Date;
  document_ids: string[];
};
const linkSummary = (l: LinkRow): ShareLinkSummary => ({
  id: l.id,
  expiresAt: new Date(l.expires_at).toISOString(),
  revokedAt: l.revoked_at ? new Date(l.revoked_at).toISOString() : null,
  hasPasscode: Boolean(l.passcode_hash),
  allowDownloads: l.allow_downloads,
  documentCount: l.document_ids?.length ?? 0,
  accessCount: l.access_count,
  lastAccessedAt: l.last_accessed_at ? new Date(l.last_accessed_at).toISOString() : null,
  createdAt: new Date(l.created_at).toISOString(),
});

async function linksFor(ctx: AuthContext, kind: ReportKind, subjectId: string) {
  const rows = await withUser(
    ctx,
    (tx) => tx<LinkRow[]>`
      select id, household_id, kind::text, subject_id, passcode_hash, allow_downloads, expires_at, revoked_at,
             access_count, last_accessed_at, created_at, document_ids
        from public.share_links where kind = ${kind} and subject_id = ${subjectId} order by created_at desc`,
  );
  return rows.map(linkSummary);
}

/** Freeze the report into a new link. Returns the link once, with its address. */
async function createLink(
  ctx: AuthContext,
  householdId: string,
  petId: string,
  kind: ReportKind,
  subjectId: string,
  content: ReportContent,
  input: z.output<typeof reportShareSchema>,
): Promise<ShareLinkSummary & { url: string }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now().getTime() + input.expiresInDays * 86_400_000);
  const docIds = input.allowDownloads ? content.documents.map((d) => d.id) : [];
  const [l] = await withService(
    (tx) => tx<LinkRow[]>`
    insert into public.share_links (household_id, kind, subject_id, token_hash, passcode_hash, snapshot, allow_downloads, expires_at, created_by, document_ids)
    values (${householdId}, ${kind}, ${subjectId}, ${hashToken(token)}, ${input.passcode ? hashPasscode(input.passcode) : null},
            ${tx.json(content as never)}, ${input.allowDownloads}, ${expiresAt}, ${ctx.userId}, ${docIds})
    returning id, household_id, kind::text, subject_id, passcode_hash, allow_downloads, expires_at, revoked_at,
              access_count, last_accessed_at, created_at, document_ids`,
  );
  await withUser(ctx, (tx) =>
    audit(tx, householdId, 'share_link.created', 'share_link', l!.id, petId, {
      kind,
      expires_in_days: input.expiresInDays,
      documents: docIds.length,
    }),
  );
  return { ...linkSummary(l!), url: `${env.appBaseUrl}/share/${token}` };
}

async function revokeLinksFor(kind: ReportKind, subjectId: string) {
  await withService(
    (tx) =>
      tx`update public.share_links set revoked_at = coalesce(revoked_at, now()) where kind = ${kind} and subject_id = ${subjectId}`,
  );
}

// ───────────────────────────── Vet Visit Prep (M13) ─────────────────────────────

type PrepRow = {
  id: string;
  household_id: string;
  pet_id: string;
  appointment_id: string | null;
  title: string;
  sections: Record<string, { included?: boolean; text?: string | null; removed?: string[] }>;
  observations: string | null;
  questions: { id: string; text: string }[];
  document_ids: string[];
  created_at: Date;
  updated_at: Date;
};

async function prepDto(tx: Tx, r: PrepRow): Promise<PrepDto> {
  const [x] = await tx<{ pet_name: string; appt: string | null; can_edit: boolean }[]>`
    select p.name as pet_name,
           (select a.title || ' · ' || to_char(a.starts_at at time zone a.timezone, 'Mon DD, YYYY') from public.appointments a where a.id = ${r.appointment_id}) as appt,
           public.pp_has_pet_perm(${r.pet_id}, 'edit_records') as can_edit
      from public.pets p where p.id = ${r.pet_id}`;
  const sections = DEFAULT_PREP_SECTIONS();
  for (const k of PREP_SECTIONS) {
    const s = r.sections?.[k];
    if (s)
      sections[k] = {
        included: s.included ?? true,
        text: s.text ?? null,
        removed: s.removed ?? [],
      };
  }
  return {
    id: r.id,
    petId: r.pet_id,
    petName: x?.pet_name ?? 'Pet',
    appointmentId: r.appointment_id,
    appointmentLabel: x?.appt ?? null,
    title: r.title,
    sections,
    observations: r.observations,
    questions: r.questions ?? [],
    documentIds: r.document_ids,
    canEdit: Boolean(x?.can_edit),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export async function listPreps(ctx: AuthContext, petId?: string): Promise<PrepDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<PrepRow[]>`
      select * from public.vet_visit_preps ${petId ? tx`where pet_id = ${petId}` : tx``}
       order by updated_at desc limit 100`;
    return Promise.all(rows.map((r) => prepDto(tx, r)));
  });
}

export async function getPrep(ctx: AuthContext, id: string): Promise<PrepDto> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<PrepRow[]>`select * from public.vet_visit_preps where id = ${id}`;
    if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that visit summary.');
    return prepDto(tx, r);
  });
}

export async function createPrep(
  ctx: AuthContext,
  input: z.output<typeof prepCreateSchema>,
): Promise<PrepDto> {
  const pet = await getPet(ctx, input.petId);
  if (!pet.permissions.viewHealth || !pet.permissions.editRecords)
    throw new AppError(
      'FORBIDDEN',
      'Preparing a vet visit needs permission to see health details and add records for this pet.',
    );
  const id = await withUser(ctx, async (tx) => {
    await requireFeature(tx, pet.householdId, 'vetVisitPrep', PLUS_PREP);
    let title = input.title;
    if (!title && input.appointmentId) {
      const [a] = await tx<
        { title: string }[]
      >`select title from public.appointments where id = ${input.appointmentId} and pet_id = ${pet.id}`;
      if (!a) throw new AppError('VALIDATION_FAILED', 'That appointment isn’t for this pet.');
      title = a.title;
    }
    const [r] = await tx<{ id: string }[]>`
      insert into public.vet_visit_preps (household_id, pet_id, appointment_id, title, sections, created_by)
      values (${pet.householdId}, ${pet.id}, ${input.appointmentId ?? null}, ${title ?? `Visit for ${pet.name}`},
              ${tx.json(DEFAULT_PREP_SECTIONS() as never)}, ${ctx.userId}) returning id`;
    await audit(tx, pet.householdId, 'vet_visit_prep.created', 'vet_visit_prep', r!.id, pet.id);
    return r!.id;
  });
  return getPrep(ctx, id);
}

export async function updatePrep(
  ctx: AuthContext,
  id: string,
  patch: z.output<typeof prepUpdateSchema>,
): Promise<PrepDto> {
  const cur = await getPrep(ctx, id);
  if (!cur.canEdit) throw new AppError('FORBIDDEN', 'You can view this summary but not change it.');
  await withUser(ctx, async (tx) => {
    const cols: Record<string, unknown> = {};
    if (patch.title !== undefined) cols.title = patch.title ?? `Visit for ${cur.petName}`;
    if (patch.appointmentId !== undefined) cols.appointment_id = patch.appointmentId ?? null;
    if (patch.sections !== undefined)
      cols.sections = tx.json({ ...cur.sections, ...patch.sections } as never);
    if (patch.observations !== undefined) cols.observations = patch.observations;
    if (patch.questions !== undefined) cols.questions = tx.json(patch.questions as never);
    if (patch.documentIds !== undefined) {
      const docs = await visibleDocs(ctx, cur.petId, patch.documentIds);
      if (docs.length !== patch.documentIds.length)
        throw new AppError(
          'VALIDATION_FAILED',
          'One of those documents isn’t available for this pet.',
        );
      cols.document_ids = patch.documentIds;
    }
    if (!Object.keys(cols).length) return;
    await tx`update public.vet_visit_preps set ${tx(cols)} where id = ${id}`;
  });
  return getPrep(ctx, id);
}

export async function deletePrep(ctx: AuthContext, id: string): Promise<void> {
  const cur = await getPrep(ctx, id);
  if (!cur.canEdit) throw new AppError('FORBIDDEN', 'You can view this summary but not delete it.');
  await withUser(ctx, async (tx) => {
    const [r] = await tx<
      { household_id: string }[]
    >`delete from public.vet_visit_preps where id = ${id} returning household_id`;
    if (r)
      await audit(tx, r.household_id, 'vet_visit_prep.deleted', 'vet_visit_prep', id, cur.petId);
  });
  await revokeLinksFor('vet_visit_prep', id);
}

/** Every line each section could show (before the owner's removals and section choices). */
async function prepItems(ctx: AuthContext, prep: PrepDto) {
  const pet = await getPet(ctx, prep.petId);
  const h = await householdOf(ctx, pet);
  const today = todayIn(h.timezone);
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const [meds, entries, appts, weights, docs] = await Promise.all([
    listMedications(ctx, { petId: pet.id, status: 'active' }),
    timeline(ctx, { petId: pet.id, from: yearAgo, limit: 60 } as never),
    listAppointments(ctx, { petId: pet.id }),
    listWeights(ctx, pet.id),
    visibleDocs(ctx, pet.id, prep.documentIds),
  ]);
  const items: Record<PrepSection, string[]> = {
    profile: profileItems(pet, today),
    history: [
      ...(pet.medicalConditions ?? []).map((c) => `Condition: ${c}`),
      ...(pet.specialCareNotes ? [`Special care: ${pet.specialCareNotes}`] : []),
    ],
    medications: meds.map(
      (m) =>
        `${m.name} — ${m.dosageText}, ${m.frequencyText}${m.startDate ? ` (since ${formatDateUS(m.startDate)})` : ''}`,
    ),
    allergies: [
      ...(pet.allergies ?? []).map((a) => `Allergy: ${a}`),
      ...(pet.sensitivities ?? []).map((s) => `Sensitivity: ${s}`),
    ],
    records: entries
      .filter((e) => e.source === 'record' || e.source === 'vaccination')
      .slice(0, 15)
      .map(
        (e) =>
          `${formatDateUS(e.date)} · ${HEALTH_RECORD_TYPE_LABEL[e.recordType]}: ${e.title}${e.detail ? ` — ${e.detail}` : ''}`,
      ),
    visits: appts
      .filter(
        (a) =>
          a.kind === 'vet' &&
          a.status !== 'cancelled' &&
          a.id !== prep.appointmentId &&
          a.localDate <= today,
      )
      .slice(0, 8)
      .map(
        (a) =>
          `${formatDateUS(a.localDate)} · ${a.title}${a.providerName ? ` at ${a.providerName}` : ''}${a.reason ? ` — ${a.reason}` : ''}`,
      ),
    observations: [],
    questions: prep.questions.map((q) => q.text),
    documents: docs.map(docLine),
    weight: weights.slice(0, 6).map((w) => `${formatDateUS(w.measuredOn)}: ${w.weight} ${w.unit}`),
  };
  const appt = prep.appointmentId ? appts.find((a) => a.id === prep.appointmentId) : null;
  return { pet, h, items, docs, appt };
}

/** The summary as it reads now: live records, minus what the owner removed, plus their words. */
export async function prepContent(ctx: AuthContext, id: string): Promise<ReportContent> {
  const prep = await getPrep(ctx, id);
  const { pet, h, items, docs, appt } = await prepItems(ctx, prep);
  const sections: ReportSection[] = [];
  for (const k of PREP_SECTIONS) {
    const s = prep.sections[k];
    if (!s.included) continue;
    const text = k === 'observations' ? prep.observations : s.text;
    const list = items[k].filter((i) => !s.removed.includes(i));
    if (!text && !list.length && k !== 'questions' && k !== 'observations') continue;
    sections.push({ key: k, label: PREP_SECTION_LABEL[k], text, items: list });
  }
  return {
    kind: 'vet_visit_prep',
    title: prep.title,
    subtitle: `${pet.name}${appt ? ` · ${formatDateUS(appt.localDate)}${appt.providerName ? ` · ${appt.providerName}` : ''}` : ''}`,
    generatedAt: now().toISOString(),
    timezone: h.timezone,
    lastUpdated: prep.updatedAt,
    photo: await petPhotoDataUrl(pet.id, 240),
    notice: REPORT_NOTICE.vet_visit_prep,
    sections,
    documents: prep.sections.documents.included ? docs : [],
  };
}

/** Every line each section could show, including removed ones, so the editor can put items back. */
export async function prepCandidates(
  ctx: AuthContext,
  id: string,
): Promise<Record<string, string[]>> {
  const prep = await getPrep(ctx, id);
  const { items } = await prepItems(ctx, prep);
  const out: Record<string, string[]> = {};
  for (const k of PREP_SECTIONS) out[k] = [...new Set([...items[k], ...prep.sections[k].removed])];
  return out;
}

export async function sharePrep(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof reportShareSchema>,
) {
  const prep = await getPrep(ctx, id);
  const pet = await getPet(ctx, prep.petId);
  const h = await householdOf(ctx, pet);
  if (!(await canSharePet(ctx, h, pet.id)))
    throw new AppError(
      'FORBIDDEN',
      'Only the owner, or someone allowed to share this pet, can make a link.',
    );
  await withUser(ctx, (tx) => requireFeature(tx, h.id, 'vetVisitPrep', PLUS_PREP));
  const content = await prepContent(ctx, id);
  return createLink(ctx, h.id, pet.id, 'vet_visit_prep', id, content, input);
}

export async function prepLinks(ctx: AuthContext, id: string) {
  await getPrep(ctx, id);
  return linksFor(ctx, 'vet_visit_prep', id);
}

// ───────────────────────────── Pet Health Passport (M14) ─────────────────────────────

const DEFAULT_PASSPORT: PassportSection[] = [
  'profile',
  'contacts',
  'vet',
  'allergies',
  'medications',
  'vaccinations',
  'health',
];

export async function getPassport(ctx: AuthContext, petId: string): Promise<PassportDto> {
  const pet = await getPet(ctx, petId);
  if (!pet.permissions.viewHealth)
    throw new AppError(
      'FORBIDDEN',
      'The Health Passport needs permission to see health details for this pet.',
    );
  const h = await householdOf(ctx, pet);
  const [row] = await withUser(
    ctx,
    (tx) => tx<
      {
        sections: PassportSection[];
        document_ids: string[];
        notes: string | null;
        updated_at: Date;
      }[]
    >`
      select sections, document_ids, notes, updated_at from public.health_passports where pet_id = ${petId}`,
  );
  const plan = await withUser(ctx, (tx) => planFeature(tx, h.id, 'downloadableReports'));
  return {
    petId,
    petName: pet.name,
    sections: row?.sections ?? DEFAULT_PASSPORT,
    documentIds: row?.document_ids ?? [],
    notes: row?.notes ?? null,
    canEdit: pet.permissions.editRecords,
    canShare: plan && (await canSharePet(ctx, h, petId)),
    shareLinks: await linksFor(ctx, 'health_passport', petId),
    updatedAt: row ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function updatePassport(
  ctx: AuthContext,
  petId: string,
  patch: z.output<typeof passportUpdateSchema>,
): Promise<PassportDto> {
  const cur = await getPassport(ctx, petId);
  if (!cur.canEdit) throw new AppError('FORBIDDEN', 'You can view the passport but not change it.');
  const pet = await getPet(ctx, petId);
  const sections = patch.sections
    ? PASSPORT_SECTIONS.filter((s) => patch.sections!.includes(s))
    : cur.sections;
  let docIds = cur.documentIds;
  if (patch.documentIds !== undefined) {
    const docs = await visibleDocs(ctx, petId, patch.documentIds);
    if (docs.length !== patch.documentIds.length)
      throw new AppError(
        'VALIDATION_FAILED',
        'One of those documents isn’t available for this pet.',
      );
    docIds = patch.documentIds;
  }
  const notes = patch.notes !== undefined ? patch.notes : cur.notes;
  await withUser(
    ctx,
    (tx) => tx`
      insert into public.health_passports (household_id, pet_id, sections, document_ids, notes, updated_by)
      values (${pet.householdId}, ${petId}, ${sections}, ${docIds}, ${notes}, ${ctx.userId})
      on conflict (pet_id) do update set sections = excluded.sections, document_ids = excluded.document_ids,
        notes = excluded.notes, updated_by = excluded.updated_by`,
  );
  return getPassport(ctx, petId);
}

export async function passportContent(ctx: AuthContext, petId: string): Promise<ReportContent> {
  const pp = await getPassport(ctx, petId);
  const pet = await getPet(ctx, petId);
  const h = await householdOf(ctx, pet);
  const today = todayIn(h.timezone);
  const [contacts, meds, vax, docs] = await Promise.all([
    listContacts(ctx),
    listMedications(ctx, { petId, status: 'active' }),
    listVaccinations(ctx, petId),
    pet.permissions.viewDocuments ? visibleDocs(ctx, petId, pp.documentIds) : Promise.resolve([]),
  ]);
  const card = await cardRow(petId);
  const owner = await ownerContact(h.id);
  const items: Record<PassportSection, { text: string | null; items: string[] }> = {
    profile: { text: null, items: profileItems(pet, today) },
    contacts: {
      text: null,
      items: [
        `Owner: ${owner.name}${owner.phone ? ` · ${owner.phone}` : ''}`,
        ...(card?.emergency_contacts ?? []).map(
          (p) => `${p.name}${p.relation ? ` (${p.relation})` : ''} · ${p.phone}`,
        ),
        ...contacts.filter((c) => c.kind === 'emergency_person').map((c) => contactLine(c)!),
      ],
    },
    vet: {
      text: null,
      items: [
        pet.primaryVet ? `Primary vet: ${contactLine(pet.primaryVet)}` : null,
        pet.emergencyVet ? `Emergency vet: ${contactLine(pet.emergencyVet)}` : null,
      ].filter((x): x is string => Boolean(x)),
    },
    allergies: {
      text: null,
      items: [
        ...(pet.allergies ?? []).map((a) => `Allergy: ${a}`),
        ...(pet.sensitivities ?? []).map((s) => `Sensitivity: ${s}`),
      ],
    },
    medications: {
      text: null,
      items: meds.map(
        (m) =>
          `${m.name} — ${m.dosageText}, ${m.frequencyText}${m.instructions ? ` (${m.instructions})` : ''}`,
      ),
    },
    vaccinations: {
      text: null,
      items: vax.map(
        (v) =>
          `${v.vaccineName} — given ${formatDateUS(v.administeredOn)}${v.nextDueOn ? `, next due ${formatDateUS(v.nextDueOn)}` : ''}${v.clinicName ? ` · ${v.clinicName}` : ''}`,
      ),
    },
    health: {
      text: pp.notes,
      items: [
        ...(pet.medicalConditions ?? []).map((c) => `Condition: ${c}`),
        ...(pet.specialCareNotes ? [`Special care: ${pet.specialCareNotes}`] : []),
      ],
    },
    documents: { text: null, items: docs.map(docLine) },
  };
  const sections: ReportSection[] = pp.sections.map((k) => ({
    key: k,
    label: PASSPORT_SECTION_LABEL[k],
    ...items[k],
  }));
  return {
    kind: 'health_passport',
    title: `${pet.name}’s Health Passport`,
    subtitle: `${SPECIES_LABEL[pet.species]}${pet.breed ? ` · ${pet.breed}` : ''}`,
    generatedAt: now().toISOString(),
    timezone: h.timezone,
    lastUpdated: pp.updatedAt,
    photo: pp.sections.includes('profile') ? await petPhotoDataUrl(petId, 240) : null,
    notice: REPORT_NOTICE.health_passport,
    sections,
    documents: pp.sections.includes('documents') ? docs : [],
  };
}

/** PDF/printing and sharing the passport are Plus features (viewing it is free). */
export async function requirePassportDownloads(ctx: AuthContext, petId: string) {
  const pet = await getPet(ctx, petId);
  await withUser(ctx, (tx) =>
    requireFeature(tx, pet.householdId, 'downloadableReports', PLUS_REPORTS),
  );
}

export async function sharePassport(
  ctx: AuthContext,
  petId: string,
  input: z.output<typeof reportShareSchema>,
) {
  const pp = await getPassport(ctx, petId);
  const pet = await getPet(ctx, petId);
  const h = await householdOf(ctx, pet);
  await withUser(ctx, (tx) => requireFeature(tx, h.id, 'downloadableReports', PLUS_REPORTS));
  if (!(await canSharePet(ctx, h, petId)))
    throw new AppError(
      'FORBIDDEN',
      'Only the owner, or someone allowed to share this pet, can make a link.',
    );
  void pp;
  const content = await passportContent(ctx, petId);
  return createLink(ctx, h.id, petId, 'health_passport', petId, content, input);
}

// ───────────────────────────── Emergency Pet Card (M15) ─────────────────────────────

type CardRow = {
  emergency_contacts: { name: string; phone: string; relation: string | null }[];
  show_owner_phone: boolean;
  include_medications: boolean;
  include_allergies: boolean;
  important_notes: string | null;
  updated_at: Date;
};
async function cardRow(petId: string): Promise<CardRow | null> {
  const [r] = await withService(
    (tx) => tx<CardRow[]>`
      select emergency_contacts, show_owner_phone, include_medications, include_allergies, important_notes, updated_at
        from public.emergency_cards where pet_id = ${petId}`,
  );
  return r ?? null;
}

/**
 * The card is for anyone caring for the pet in an emergency, so everyone who can see the pet sees
 * it — including allergies and medications when the owner chose to put them on the card (D-083).
 */
export async function getCard(ctx: AuthContext, petId: string): Promise<CardDto> {
  const pet = await getPet(ctx, petId);
  const h = await householdOf(ctx, pet);
  const row = await cardRow(petId);
  const owner = await ownerContact(h.id);
  const card = {
    emergencyContacts: row?.emergency_contacts ?? [],
    showOwnerPhone: row?.show_owner_phone ?? true,
    includeMedications: row?.include_medications ?? true,
    includeAllergies: row?.include_allergies ?? true,
    importantNotes: row?.important_notes ?? null,
  };
  // Health fields the owner chose to show, read with service rights (the pet visibility check passed above).
  const [health] = await withService(
    (tx) => tx<
      {
        allergies: string[];
        sensitivities: string[];
        medical_conditions: string[];
        updated_at: Date;
      }[]
    >`
      select allergies, sensitivities, medical_conditions, updated_at from public.pets where id = ${petId}`,
  );
  const meds = card.includeMedications
    ? await withService(
        (tx) => tx<
          { name: string; dosage_text: string; frequency_text: string; updated_at: Date }[]
        >`
          select name, dosage_text, frequency_text, updated_at from public.medications
           where pet_id = ${petId} and status = 'active' order by name`,
      )
    : [];
  const sections: ReportSection[] = [
    {
      key: 'pet',
      label: 'Pet',
      text: null,
      items: profileItems(pet, todayIn(h.timezone)).filter((i) => !i.startsWith('Weight')),
    },
  ];
  if (card.includeAllergies) {
    const list = [
      ...(health?.allergies ?? []).map((a) => `Allergy: ${a}`),
      ...(health?.sensitivities ?? []).map((s) => `Sensitivity: ${s}`),
      ...(health?.medical_conditions ?? []).map((c) => `Condition: ${c}`),
    ];
    sections.push({
      key: 'allergies',
      label: 'Allergies and conditions',
      text: list.length ? null : 'None recorded.',
      items: list,
    });
  }
  if (card.includeMedications)
    sections.push({
      key: 'medications',
      label: 'Current medications',
      text: meds.length ? null : 'None recorded.',
      items: meds.map((m) => `${m.name} — ${m.dosage_text}, ${m.frequency_text}`),
    });
  if (card.importantNotes)
    sections.push({ key: 'notes', label: 'Important notes', text: card.importantNotes, items: [] });
  sections.push({
    key: 'vets',
    label: 'Veterinarians',
    text: pet.primaryVet || pet.emergencyVet ? null : 'No vet saved yet.',
    items: [
      pet.emergencyVet ? `Emergency: ${contactLine(pet.emergencyVet)}` : null,
      pet.primaryVet ? `Regular vet: ${contactLine(pet.primaryVet)}` : null,
    ].filter((x): x is string => Boolean(x)),
  });
  sections.push({
    key: 'contacts',
    label: 'Who to call',
    text: null,
    items: [
      card.showOwnerPhone && owner.phone
        ? `${owner.name} (owner) · ${owner.phone}`
        : `${owner.name} (owner)`,
      ...card.emergencyContacts.map(
        (p) => `${p.name}${p.relation ? ` (${p.relation})` : ''} · ${p.phone}`,
      ),
    ],
  });
  const stamps = [row?.updated_at, health?.updated_at, ...meds.map((m) => m.updated_at)]
    .filter(Boolean)
    .map((d) => new Date(d!).getTime());
  return {
    petId,
    petName: pet.name,
    ...card,
    ownerPhoneOnFile: Boolean(owner.phone),
    canEdit: pet.permissions.editRecords,
    content: {
      kind: 'emergency_card',
      title: `Emergency card: ${pet.name}`,
      subtitle: `${SPECIES_LABEL[pet.species]}${pet.breed ? ` · ${pet.breed}` : ''}`,
      generatedAt: now().toISOString(),
      timezone: h.timezone,
      lastUpdated: stamps.length ? new Date(Math.max(...stamps)).toISOString() : null,
      photo: await petPhotoDataUrl(petId, 240),
      notice: REPORT_NOTICE.emergency_card,
      sections,
      documents: [],
    },
  };
}

export async function updateCard(
  ctx: AuthContext,
  petId: string,
  patch: z.output<typeof cardUpdateSchema>,
): Promise<CardDto> {
  const cur = await getCard(ctx, petId);
  if (!cur.canEdit) throw new AppError('FORBIDDEN', 'You can view the card but not change it.');
  const pet = await getPet(ctx, petId);
  const next = {
    emergency_contacts: patch.emergencyContacts ?? cur.emergencyContacts,
    show_owner_phone: patch.showOwnerPhone ?? cur.showOwnerPhone,
    include_medications: patch.includeMedications ?? cur.includeMedications,
    include_allergies: patch.includeAllergies ?? cur.includeAllergies,
    important_notes: patch.importantNotes !== undefined ? patch.importantNotes : cur.importantNotes,
  };
  await withUser(ctx, async (tx) => {
    await tx`
      insert into public.emergency_cards (household_id, pet_id, emergency_contacts, show_owner_phone, include_medications, include_allergies, important_notes, updated_by)
      values (${pet.householdId}, ${petId}, ${tx.json(next.emergency_contacts as never)}, ${next.show_owner_phone}, ${next.include_medications},
              ${next.include_allergies}, ${next.important_notes}, ${ctx.userId})
      on conflict (pet_id) do update set emergency_contacts = excluded.emergency_contacts, show_owner_phone = excluded.show_owner_phone,
        include_medications = excluded.include_medications, include_allergies = excluded.include_allergies,
        important_notes = excluded.important_notes, updated_by = excluded.updated_by`;
    await audit(tx, pet.householdId, 'emergency_card.updated', 'emergency_card', null, petId);
  });
  return getCard(ctx, petId);
}

// ───────────────────────────── Lost Pet pack (M23) ─────────────────────────────

type LostRow = {
  identifying_info: string | null;
  last_seen: string | null;
  show_microchip: boolean;
  show_owner_phone: boolean;
  show_owner_email: boolean;
  show_emergency_contacts: boolean;
  extra_contact: string | null;
};

export async function getLostPack(ctx: AuthContext, petId: string): Promise<LostPackDto> {
  const pet = await getPet(ctx, petId);
  const h = await householdOf(ctx, pet);
  const [row] = await withUser(
    ctx,
    (tx) => tx<LostRow[]>`select * from public.lost_pet_packs where pet_id = ${petId}`,
  );
  const s = {
    identifyingInfo: row?.identifying_info ?? null,
    lastSeen: row?.last_seen ?? null,
    showMicrochip: row?.show_microchip ?? true,
    showOwnerPhone: row?.show_owner_phone ?? true,
    showOwnerEmail: row?.show_owner_email ?? false,
    showEmergencyContacts: row?.show_emergency_contacts ?? true,
    extraContact: row?.extra_contact ?? null,
  };
  const owner = await ownerContact(h.id);
  const card = await cardRow(petId);
  const contact = [
    s.showOwnerPhone && owner.phone ? `${owner.name} · ${owner.phone}` : null,
    s.showOwnerEmail && owner.email ? `${owner.name} · ${owner.email}` : null,
    ...(s.showEmergencyContacts
      ? (card?.emergency_contacts ?? []).map((p) => `${p.name} · ${p.phone}`)
      : []),
    s.extraContact,
  ].filter((x): x is string => Boolean(x));
  const describe = [
    `${SPECIES_LABEL[pet.species]}${pet.breed ? ` · ${pet.breed}` : ''}`,
    [pet.sex !== 'unknown' ? SEX_LABEL[pet.sex] : null, formatAge(pet, todayIn(h.timezone))]
      .filter(Boolean)
      .join(', ') || null,
    pet.color ? `Color: ${pet.color}` : null,
    pet.identifyingFeatures ? `Markings: ${pet.identifyingFeatures}` : null,
    s.showMicrochip && pet.microchipNumber
      ? `Microchipped: ${pet.microchipNumber}`
      : pet.microchipNumber
        ? 'Microchipped'
        : null,
  ].filter((x): x is string => Boolean(x));
  const sections: ReportSection[] = [
    { key: 'description', label: 'What they look like', text: s.identifyingInfo, items: describe },
  ];
  if (s.lastSeen)
    sections.push({ key: 'last_seen', label: 'Last seen', text: s.lastSeen, items: [] });
  sections.push({
    key: 'contact',
    label: 'If you’ve seen them, please contact',
    text: contact.length ? null : 'No contact details chosen yet.',
    items: contact,
  });
  return {
    petId,
    petName: pet.name,
    ...s,
    canEdit: pet.permissions.editRecords,
    canShare: await canSharePet(ctx, h, petId),
    shareLinks: await linksFor(ctx, 'lost_pet_pack', petId),
    content: {
      kind: 'lost_pet_pack',
      title: `Lost ${pet.species}: ${pet.name}`,
      subtitle: s.lastSeen ? `Last seen: ${s.lastSeen}` : null,
      generatedAt: now().toISOString(),
      timezone: h.timezone,
      lastUpdated: null,
      photo: await petPhotoDataUrl(petId, 600),
      notice: REPORT_NOTICE.lost_pet_pack,
      sections,
      documents: [],
    },
  };
}

export async function updateLostPack(
  ctx: AuthContext,
  petId: string,
  patch: z.output<typeof lostPackUpdateSchema>,
): Promise<LostPackDto> {
  const cur = await getLostPack(ctx, petId);
  if (!cur.canEdit) throw new AppError('FORBIDDEN', 'You can view this pack but not change it.');
  const pet = await getPet(ctx, petId);
  const v = <T>(p: T | undefined, c: T) => (p !== undefined ? p : c);
  const next = {
    identifying_info: v(patch.identifyingInfo, cur.identifyingInfo),
    last_seen: v(patch.lastSeen, cur.lastSeen),
    show_microchip: v(patch.showMicrochip, cur.showMicrochip),
    show_owner_phone: v(patch.showOwnerPhone, cur.showOwnerPhone),
    show_owner_email: v(patch.showOwnerEmail, cur.showOwnerEmail),
    show_emergency_contacts: v(patch.showEmergencyContacts, cur.showEmergencyContacts),
    extra_contact: v(patch.extraContact, cur.extraContact),
  };
  await withUser(
    ctx,
    (tx) => tx`
      insert into public.lost_pet_packs ${tx({ household_id: pet.householdId, pet_id: petId, updated_by: ctx.userId, ...next })}
      on conflict (pet_id) do update set identifying_info = excluded.identifying_info, last_seen = excluded.last_seen,
        show_microchip = excluded.show_microchip, show_owner_phone = excluded.show_owner_phone,
        show_owner_email = excluded.show_owner_email, show_emergency_contacts = excluded.show_emergency_contacts,
        extra_contact = excluded.extra_contact, updated_by = excluded.updated_by`,
  );
  return getLostPack(ctx, petId);
}

/** A public lost-pet link shows contact details to anyone, so it asks for the password first. */
export async function shareLostPack(
  ctx: AuthContext,
  petId: string,
  input: z.output<typeof reportShareSchema>,
) {
  await requireRecentReauth(ctx);
  const pack = await getLostPack(ctx, petId);
  if (!pack.canShare)
    throw new AppError(
      'FORBIDDEN',
      'Only the owner, or someone allowed to share this pet, can make a link.',
    );
  const pet = await getPet(ctx, petId);
  return createLink(ctx, pet.householdId, petId, 'lost_pet_pack', petId, pack.content, input);
}

// ───────────────────────────── public share: documents ─────────────────────────────

/** A document attached to a share link, for a visitor who already opened the link. */
export async function sharedDocumentFile(
  linkId: string,
  documentId: string,
): Promise<{ bytes: Uint8Array; mime: string; filename: string }> {
  const [d] = await withService(
    (tx) => tx<{ title: string; mime_type: string; storage_path: string }[]>`
      select d.title, d.mime_type, d.storage_path
        from public.share_links l join public.pet_documents d on d.id = ${documentId} and d.household_id = l.household_id
       where l.id = ${linkId} and l.allow_downloads and ${documentId} = any(l.document_ids) and d.archived_at is null`,
  );
  if (!d) throw new AppError('NOT_FOUND', 'That document isn’t part of this link.');
  const bytes = await fileStore().get('pet-documents', d.storage_path);
  if (!bytes) throw new AppError('NOT_FOUND', 'That document is no longer available.');
  const ext = d.storage_path.split('.').pop();
  const safe =
    d.title
      .replace(/[^\w .()-]+/g, '')
      .trim()
      .slice(0, 100) || 'document';
  return { bytes, mime: d.mime_type, filename: `${safe}.${ext}` };
}

export const reportFilename = (c: ReportContent, ext: string) =>
  `${REPORT_KIND_LABEL[c.kind]} ${c.title}`
    .replace(/[^\w .()-]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 80) + `.${ext}`;

// ───────────────────────────── all share links (Settings → Privacy) ─────────────────────────────

export interface SharedLinkOverview extends ShareLinkSummary {
  kind: string;
  kindLabel: string;
  subject: string;
  manageHref: string | null;
}

/** Every link the person can manage: all of the household's for the owner, their own otherwise. */
export async function listAllShareLinks(ctx: AuthContext): Promise<SharedLinkOverview[]> {
  const rows = await withUser(
    ctx,
    (tx) => tx<(LinkRow & { subject: string | null; pet_id: string | null })[]>`
      select l.id, l.household_id, l.kind::text, l.subject_id, l.passcode_hash, l.allow_downloads, l.expires_at, l.revoked_at,
             l.access_count, l.last_accessed_at, l.created_at, l.document_ids,
             case l.kind
               when 'handover_report' then (select r.title from public.care_handover_reports r where r.id = l.subject_id)
               when 'vet_visit_prep' then (select v.title || ' (' || p.name || ')' from public.vet_visit_preps v join public.pets p on p.id = v.pet_id where v.id = l.subject_id)
               else (select p.name from public.pets p where p.id = l.subject_id)
             end as subject,
             case l.kind
               when 'vet_visit_prep' then (select v.pet_id from public.vet_visit_preps v where v.id = l.subject_id)
               when 'handover_report' then null
               else l.subject_id
             end as pet_id
        from public.share_links l order by l.created_at desc limit 200`,
  );
  return rows.map((r) => ({
    ...linkSummary(r),
    kind: r.kind,
    kindLabel: REPORT_KIND_LABEL[r.kind as ReportKind | 'handover_report'] ?? 'Shared report',
    subject: r.subject ?? 'Deleted item',
    manageHref:
      r.kind === 'handover_report'
        ? '/family/handover'
        : r.kind === 'vet_visit_prep' && r.pet_id
          ? `/pets/${r.pet_id}/vet-visit/${r.subject_id}`
          : r.kind === 'health_passport' && r.pet_id
            ? `/pets/${r.pet_id}/passport`
            : r.kind === 'lost_pet_pack' && r.pet_id
              ? `/pets/${r.pet_id}/lost-pet`
              : null,
  }));
}
