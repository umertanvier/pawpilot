import 'server-only';
import { PDFDocument } from 'pdf-lib';
import {
  APPLICATION_STATUS_LABEL,
  APP_DOC_ROLE_LABEL,
  AppError,
  BILL_COPY,
  PROGRAM_TYPES,
  PROGRAM_TYPE_LABEL,
  defaultApplicationChecklist,
  formatMoney,
  zonedTimeToUtc,
  type AdminProgramDto,
  type AppDocRole,
  type ApplicationDto,
  type AssistanceSearchResultDto,
  type IssueReportDto,
  type ProgramDto,
  type ProgramType,
  type applicationCreateSchema,
  type applicationDocumentsSchema,
  type applicationUpdateSchema,
  type assistanceSearchSchema,
  type issueReportSchema,
  type programVerifySchema,
  type programWriteSchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { ZIP_ATTRIBUTION, lookupZip, milesBetween } from '../data/zips';
import { withService, withUser, type Tx } from '../db';
import { fileStore } from '../storage';
import { requireRecentReauth } from './account';
import { appendDocument } from './insurance';
import {
  dateStr,
  iso,
  moneyHousehold,
  num,
  requireFeature,
  requireMoney,
  visibleDocuments,
} from './money-common';
import { saveReminder } from './reminders';
import { TextPdf, pdfSafe } from './text-pdf';

// ── Directory search (M24-E) ────────────────────────────────────────────────
type ProgramRow = {
  id: string;
  slug: string;
  name: string;
  organization: string;
  program_type: ProgramType;
  description: string;
  website_url: string;
  application_url: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  latitude: string | null;
  longitude: string | null;
  coverage_scope: ProgramDto['coverageScope'];
  service_states: string[];
  service_radius_miles: number | null;
  eligibility: string | null;
  application_requirements: string | null;
  species: string[];
  source_urls: string[];
  status: AdminProgramDto['status'];
  last_verified_at: Date | null;
  verification_notes: string | null;
  verified_by_name?: string | null;
  open_reports?: number;
  updated_at: Date;
};

const serviceArea = (p: ProgramRow) =>
  p.coverage_scope === 'national'
    ? 'Nationwide'
    : p.coverage_scope === 'state'
      ? `Serves ${p.service_states.join(', ')}`
      : p.city && p.state
        ? `${p.city}, ${p.state}${p.service_radius_miles ? ` and about ${p.service_radius_miles} miles around` : ''}`
        : p.service_states.length
          ? `Serves ${p.service_states.join(', ')}`
          : 'Local';

const programDto = (p: ProgramRow, distance: number | null): ProgramDto => ({
  id: p.id,
  slug: p.slug,
  name: p.name,
  organization: p.organization,
  programType: p.program_type,
  typeLabel: PROGRAM_TYPE_LABEL[p.program_type],
  description: p.description,
  websiteUrl: p.website_url,
  applicationUrl: p.application_url,
  phone: p.phone,
  email: p.email,
  address: p.address,
  city: p.city,
  state: p.state,
  coverageScope: p.coverage_scope,
  serviceArea: serviceArea(p),
  eligibility: p.eligibility,
  applicationRequirements: p.application_requirements,
  species: p.species,
  sourceUrls: p.source_urls,
  lastVerifiedAt: iso(p.last_verified_at)!,
  distanceMiles: distance == null ? null : Math.round(distance),
});

/**
 * Programs that may help near a ZIP code. Only verified listings; grouped by kind of help in a
 * fixed order, nearest first within a group — never ranked by "best".
 */
export async function searchPrograms(
  ctx: AuthContext,
  q: z.output<typeof assistanceSearchSchema>,
): Promise<AssistanceSearchResultDto> {
  const place = lookupZip(q.zip);
  if (!place)
    throw new AppError('VALIDATION_FAILED', undefined, {
      fields: { zip: 'We don’t recognize that ZIP code.' },
    });
  const rows = await withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx).catch(() => null);
    if (h)
      await requireFeature(
        tx,
        h.id,
        'assistanceFinder',
        'The Assistance Finder isn’t included in your plan.',
      );
    return tx<
      ProgramRow[]
    >`select * from public.financial_assistance_programs where status = 'active'`;
  });
  const text = q.q?.toLowerCase();
  const results: ProgramDto[] = [];
  for (const p of rows) {
    if (q.types?.length && !q.types.includes(p.program_type)) continue;
    if (q.species && !p.species.includes(q.species)) continue;
    if (
      text &&
      ![p.name, p.organization, p.description, p.eligibility ?? ''].some((s) =>
        s.toLowerCase().includes(text),
      )
    )
      continue;
    const hasCoords = p.latitude != null && p.longitude != null;
    const dist = hasCoords
      ? milesBetween(place, { lat: Number(p.latitude), lon: Number(p.longitude) })
      : null;
    let match = false;
    if (p.coverage_scope === 'national') match = true;
    else if (p.coverage_scope === 'state') match = p.service_states.includes(place.state);
    else if (dist != null)
      match =
        dist <= Math.min(p.service_radius_miles ?? q.radiusMiles, q.radiusMiles) ||
        (p.service_states.includes(place.state) && dist <= q.radiusMiles);
    else match = p.service_states.includes(place.state);
    if (match) results.push(programDto(p, dist));
  }
  const order = (t: ProgramType) => PROGRAM_TYPES.indexOf(t);
  results.sort(
    (a, b) =>
      order(a.programType) - order(b.programType) ||
      (a.distanceMiles ?? -1) - (b.distanceMiles ?? -1) ||
      a.name.localeCompare(b.name),
  );
  return {
    zip: q.zip,
    place: { city: place.city, state: place.state },
    results,
    notice: BILL_COPY.assistanceChanges,
    attribution: ZIP_ATTRIBUTION,
  };
}

export async function getProgram(ctx: AuthContext, id: string): Promise<ProgramDto> {
  return withUser(ctx, async (tx) => {
    const [p] = await tx<
      ProgramRow[]
    >`select * from public.financial_assistance_programs where id = ${id} and status = 'active'`;
    if (!p) throw new AppError('NOT_FOUND', 'That listing isn’t available.');
    return programDto(p, null);
  });
}

export async function reportIssue(
  ctx: AuthContext,
  programId: string,
  input: z.output<typeof issueReportSchema>,
): Promise<void> {
  await withUser(ctx, async (tx) => {
    const [p] =
      await tx`select 1 from public.financial_assistance_programs where id = ${programId} and status = 'active'`;
    if (!p) throw new AppError('NOT_FOUND');
    await tx`insert into public.program_issue_reports (program_id, reported_by, kind, note)
             values (${programId}, ${ctx.userId}, ${input.kind}, ${input.note ?? null})`;
  });
}

// ── Applications (M24-F) ────────────────────────────────────────────────────
type AppRow = {
  id: string;
  household_id: string;
  pet_id: string | null;
  pet_name: string | null;
  program_id: string | null;
  program_snapshot: Record<string, string | null>;
  status: ApplicationDto['status'];
  checklist: ApplicationDto['checklist'];
  applied_on: Date | null;
  decision_on: Date | null;
  follow_up_on: Date | null;
  amount_requested_cents: string | null;
  amount_received_cents: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  notes: string | null;
  follow_up_reminder_id: string | null;
  reminder_active: boolean | null;
  can_edit: boolean;
  created_at: Date;
  updated_at: Date;
};
const APP_SELECT = (tx: Tx) => tx`
  a.*, p.name as pet_name, r.active as reminder_active,
  public.pp_can_money(a.household_id, a.pet_id, 'manage_expenses') as can_edit
  from public.assistance_applications a
  left join public.pets p on p.id = a.pet_id
  left join public.reminders r on r.id = a.follow_up_reminder_id`;

async function appDtos(tx: Tx, rows: AppRow[]): Promise<ApplicationDto[]> {
  const docs = rows.length
    ? await tx<
        {
          application_id: string;
          document_id: string;
          title: string;
          role: AppDocRole;
          document_date: Date | null;
          pet_name: string;
        }[]
      >`
        select ad.application_id, ad.document_id, d.title, ad.role, d.document_date, p.name as pet_name
          from public.assistance_application_documents ad
          join public.pet_documents d on d.id = ad.document_id join public.pets p on p.id = d.pet_id
         where ad.application_id = any(${rows.map((r) => r.id)}) order by ad.sort_order`
    : [];
  return rows.map((r) => {
    const s = r.program_snapshot;
    return {
      id: r.id,
      petId: r.pet_id,
      petName: r.pet_name,
      programId: r.program_id,
      program: {
        name: s.name ?? 'Program',
        organization: s.organization ?? null,
        websiteUrl: s.websiteUrl ?? null,
        applicationUrl: s.applicationUrl ?? null,
        phone: s.phone ?? null,
        email: s.email ?? null,
        eligibility: s.eligibility ?? null,
        applicationRequirements: s.applicationRequirements ?? null,
        lastVerifiedAt: s.lastVerifiedAt ?? null,
        fromDirectory: Boolean(r.program_id),
      },
      status: r.status,
      checklist: r.checklist,
      appliedOn: dateStr(r.applied_on),
      decisionOn: dateStr(r.decision_on),
      followUpOn: dateStr(r.follow_up_on),
      amountRequestedCents: num(r.amount_requested_cents),
      amountReceivedCents: num(r.amount_received_cents),
      contactName: r.contact_name,
      contactPhone: r.contact_phone,
      contactEmail: r.contact_email,
      notes: r.notes,
      remindFollowUp: Boolean(r.follow_up_reminder_id && r.reminder_active),
      documents: docs
        .filter((d) => d.application_id === r.id)
        .map((d) => ({
          documentId: d.document_id,
          title: d.title,
          role: d.role,
          documentDate: dateStr(d.document_date),
          petName: d.pet_name,
        })),
      canEdit: r.can_edit,
      createdAt: iso(r.created_at)!,
      updatedAt: iso(r.updated_at)!,
    };
  });
}

export async function listApplications(
  ctx: AuthContext,
  householdId?: string,
): Promise<ApplicationDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await tx<
      AppRow[]
    >`select ${APP_SELECT(tx)} where a.household_id = ${h.id} order by a.updated_at desc`;
    return appDtos(tx, rows);
  });
}

async function oneApp(tx: Tx, id: string): Promise<ApplicationDto> {
  const rows = await tx<AppRow[]>`select ${APP_SELECT(tx)} where a.id = ${id}`;
  if (!rows.length) throw new AppError('NOT_FOUND', 'We couldn’t find that application.');
  return (await appDtos(tx, rows))[0]!;
}
export const getApplication = (ctx: AuthContext, id: string) =>
  withUser(ctx, (tx) => oneApp(tx, id));

async function syncFollowUp(tx: Tx, id: string, remind: boolean) {
  const [a] = await tx<
    {
      household_id: string;
      pet_id: string | null;
      follow_up_on: Date | null;
      status: string;
      follow_up_reminder_id: string | null;
      name: string;
      timezone: string;
      created_by: string | null;
    }[]
  >`select a.household_id, a.pet_id, a.follow_up_on, a.status, a.follow_up_reminder_id, a.program_snapshot ->> 'name' as name, h.timezone, a.created_by
      from public.assistance_applications a join public.households h on h.id = a.household_id where a.id = ${id}`;
  if (!a) return;
  const open = !['approved', 'denied', 'withdrawn', 'closed'].includes(a.status);
  if (!(remind && open && a.follow_up_on)) {
    if (a.follow_up_reminder_id)
      await tx`update public.reminders set active = false where id = ${a.follow_up_reminder_id}`;
    return;
  }
  const date = dateStr(a.follow_up_on)!;
  const rid = await saveReminder(tx, a.follow_up_reminder_id, {
    householdId: a.household_id,
    petId: a.pet_id,
    sourceType: 'assistance_followup',
    sourceId: id,
    category: 'money',
    title: `Follow up on ${a.name}`,
    body: 'Check on your application, or note any reply you received.',
    rrule: null,
    times: [],
    startDate: date,
    dtstart: zonedTimeToUtc(date, '09:00', a.timezone),
    timezone: a.timezone,
    leadMinutes: [0],
    active: true,
    recipients: a.created_by ? [a.created_by] : [],
  });
  if (rid !== a.follow_up_reminder_id)
    await tx`update public.assistance_applications set follow_up_reminder_id = ${rid} where id = ${id}`;
}

const appCols = (i: Partial<z.output<typeof applicationUpdateSchema>>) => {
  const map: [keyof z.output<typeof applicationUpdateSchema>, string][] = [
    ['petId', 'pet_id'],
    ['status', 'status'],
    ['appliedOn', 'applied_on'],
    ['decisionOn', 'decision_on'],
    ['followUpOn', 'follow_up_on'],
    ['amountRequestedCents', 'amount_requested_cents'],
    ['amountReceivedCents', 'amount_received_cents'],
    ['contactName', 'contact_name'],
    ['contactPhone', 'contact_phone'],
    ['contactEmail', 'contact_email'],
    ['notes', 'notes'],
  ];
  const cols: Record<string, unknown> = {};
  for (const [k, c] of map) if (i[k] !== undefined) cols[c] = i[k] ?? null;
  return cols;
};

export async function createApplication(
  ctx: AuthContext,
  input: z.output<typeof applicationCreateSchema>,
): Promise<ApplicationDto> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, input.householdId);
    await requireFeature(
      tx,
      h.id,
      'assistanceFinder',
      'The Assistance Finder isn’t included in your plan.',
    );
    await requireMoney(tx, h.id, input.petId ?? null, 'manage_expenses');
    let snapshot: Record<string, string | null>;
    if (input.programId) {
      const [p] = await tx<
        ProgramRow[]
      >`select * from public.financial_assistance_programs where id = ${input.programId} and status = 'active'`;
      if (!p) throw new AppError('NOT_FOUND', 'That listing isn’t available.');
      snapshot = {
        name: p.name,
        organization: p.organization,
        websiteUrl: p.website_url,
        applicationUrl: p.application_url,
        phone: p.phone,
        email: p.email,
        eligibility: p.eligibility,
        applicationRequirements: p.application_requirements,
        lastVerifiedAt: iso(p.last_verified_at),
      };
    } else {
      const c = input.customProgram!;
      snapshot = {
        name: c.name,
        organization: c.organization ?? null,
        websiteUrl: c.websiteUrl ?? null,
        applicationUrl: null,
        phone: c.phone ?? null,
        email: c.email ?? null,
        eligibility: null,
        applicationRequirements: c.applicationRequirements ?? null,
        lastVerifiedAt: null,
      };
    }
    const id = crypto.randomUUID();
    await tx`insert into public.assistance_applications ${tx({
      id,
      household_id: h.id,
      program_id: input.programId ?? null,
      program_snapshot: tx.json(snapshot as never),
      checklist: tx.json(
        (input.checklist ??
          defaultApplicationChecklist(snapshot.applicationRequirements ?? null)) as never,
      ),
      ...appCols(input),
    })}`;
    await syncFollowUp(tx, id, input.remindFollowUp);
    return oneApp(tx, id);
  });
}

export async function updateApplication(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof applicationUpdateSchema>,
): Promise<ApplicationDto> {
  return withUser(ctx, async (tx) => {
    const cur = await oneApp(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this application.');
    const cols = appCols(input);
    if (input.checklist) cols.checklist = tx.json(input.checklist as never);
    if (Object.keys(cols).length)
      await tx`update public.assistance_applications set ${tx(cols)} where id = ${id}`;
    // Setting a follow-up date for the first time turns the reminder on unless you said otherwise.
    const firstDate = !cur.followUpOn && input.followUpOn != null;
    await syncFollowUp(tx, id, input.remindFollowUp ?? (firstDate ? true : cur.remindFollowUp));
    return oneApp(tx, id);
  });
}

export async function deleteApplication(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const cur = await oneApp(tx, id);
    if (!cur.canEdit) throw new AppError('FORBIDDEN');
    const [a] = await tx<
      { follow_up_reminder_id: string | null }[]
    >`select follow_up_reminder_id from public.assistance_applications where id = ${id}`;
    await tx`delete from public.assistance_applications where id = ${id}`;
    if (a?.follow_up_reminder_id)
      await tx`delete from public.reminders where id = ${a.follow_up_reminder_id}`;
  });
}

export async function setApplicationDocuments(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof applicationDocumentsSchema>,
): Promise<ApplicationDto> {
  return withUser(ctx, async (tx) => {
    const cur = await oneApp(tx, id);
    if (!cur.canEdit) throw new AppError('FORBIDDEN');
    const ids = input.documents.map((d) => d.documentId);
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'Each document can be added once.');
    const docs = await visibleDocuments(tx, ids);
    for (const d of input.documents) {
      const doc = docs.get(d.documentId);
      if (!doc || (cur.petId && doc.pet_id !== cur.petId))
        throw new AppError(
          'VALIDATION_FAILED',
          cur.petId
            ? 'Add documents for this application’s pet.'
            : 'One of those documents isn’t available.',
        );
    }
    const [a] = await tx<
      { household_id: string }[]
    >`select household_id from public.assistance_applications where id = ${id}`;
    await tx`delete from public.assistance_application_documents where application_id = ${id}`;
    let i = 0;
    for (const d of input.documents)
      await tx`insert into public.assistance_application_documents (household_id, application_id, document_id, role, sort_order)
               values (${a!.household_id}, ${id}, ${d.documentId}, ${d.role}, ${i++})`;
    return oneApp(tx, id);
  });
}

/** One PDF with a summary page and the chosen documents, for the owner to send themselves. */
export async function applicationPackPdf(
  ctx: AuthContext,
  id: string,
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { app, files } = await withUser(ctx, async (tx) => {
    const app = await oneApp(tx, id);
    const files = await visibleDocuments(
      tx,
      app.documents.map((d) => d.documentId),
    );
    return { app, files };
  });
  if (!app.documents.length)
    throw new AppError('VALIDATION_FAILED', 'Add at least one document first.');
  const body = await PDFDocument.create();
  const index: string[][] = [];
  for (const d of app.documents) {
    const f = files.get(d.documentId);
    const bytes = f ? await fileStore().get('pet-documents', f.storage_path) : null;
    const start = body.getPageCount() + 1;
    const r =
      bytes && f
        ? await appendDocument(body, bytes, f.mime_type)
        : { ok: false as const, reason: 'The file is missing.' };
    index.push([
      d.title + (r.ok ? '' : ` - not included: ${r.reason}`),
      APP_DOC_ROLE_LABEL[d.role],
      d.documentDate ?? '',
      r.ok ? String(start) : '-',
    ]);
  }
  const cover = async (offset: number) => {
    const pdf = await TextPdf.create(`Application - ${app.program.name}`);
    pdf.text(`Application documents: ${app.program.name}`, { size: 18, bold: true });
    pdf.text(
      `${app.petName ? `For ${app.petName} - ` : ''}prepared ${now().toISOString().slice(0, 10)} with PawPilot`,
      { muted: true, gap: 4 },
    );
    pdf.text(BILL_COPY.neverSubmits, { size: 9, muted: true, gap: 4 });
    if (app.amountRequestedCents != null)
      pdf.text(`Amount requested: ${formatMoney(app.amountRequestedCents)}`);
    pdf.text(`Status: ${APPLICATION_STATUS_LABEL[app.status]}`);
    pdf.heading('Checklist');
    for (const c of app.checklist) pdf.text(`[${c.done ? 'x' : ' '}] ${c.label}`, { indent: 6 });
    pdf.heading('Documents');
    pdf.table(
      ['Document', 'Type', 'Date', 'Page'],
      index.map((r) => [r[0]!, r[1]!, r[2]!, r[3] === '-' ? '-' : String(offset + Number(r[3]))]),
      [0.5, 0.22, 0.15, 0.13],
    );
    pdf.footer(pdfSafe(app.program.name));
    return PDFDocument.load(await pdf.save());
  };
  const draft = await cover(0);
  const final = await cover(draft.getPageCount());
  const out = await PDFDocument.create();
  out.setTitle(pdfSafe(`Application - ${app.program.name}`));
  for (const p of await out.copyPages(final, final.getPageIndices())) out.addPage(p);
  for (const p of await out.copyPages(body, body.getPageIndices())) out.addPage(p);
  const safe =
    app.program.name
      .replace(/[^\w .()-]+/g, '')
      .trim()
      .slice(0, 60) || 'application';
  return { bytes: await out.save(), filename: `Application - ${safe}.pdf` };
}

// ── Directory editors (Admin) ──────────────────────────────────────────────
export async function isDirectoryEditor(ctx: AuthContext): Promise<boolean> {
  const [r] = await withService(
    (tx) =>
      tx<
        { ok: boolean }[]
      >`select exists (select 1 from public.app_admins where user_id = ${ctx.userId} and role in ('directory_editor', 'superadmin')) as ok`,
  );
  return Boolean(r?.ok);
}

/** Editors only, and only right after a password check (MFA arrives in Phase 10). */
export async function requireEditor(
  ctx: AuthContext,
  opts: { fresh?: boolean } = {},
): Promise<void> {
  if (!(await isDirectoryEditor(ctx))) throw new AppError('NOT_FOUND');
  if (opts.fresh) await requireRecentReauth(ctx);
}

const adminDto = (p: ProgramRow): AdminProgramDto => ({
  id: p.id,
  slug: p.slug,
  name: p.name,
  organization: p.organization,
  programType: p.program_type,
  description: p.description,
  websiteUrl: p.website_url,
  applicationUrl: p.application_url,
  phone: p.phone,
  email: p.email,
  address: p.address,
  city: p.city,
  state: p.state,
  coverageScope: p.coverage_scope,
  eligibility: p.eligibility,
  applicationRequirements: p.application_requirements,
  species: p.species,
  sourceUrls: p.source_urls,
  status: p.status,
  lastVerifiedAt: iso(p.last_verified_at),
  verifiedByName: p.verified_by_name ?? null,
  verificationNotes: p.verification_notes,
  latitude: num(p.latitude),
  longitude: num(p.longitude),
  serviceStates: p.service_states,
  serviceRadiusMiles: p.service_radius_miles,
  openReports: p.open_reports ?? 0,
  updatedAt: iso(p.updated_at)!,
});

export async function adminListPrograms(
  ctx: AuthContext,
  status?: string,
): Promise<AdminProgramDto[]> {
  await requireEditor(ctx);
  const rows = await withService(
    (tx) => tx<ProgramRow[]>`
      ${ADMIN_SELECT(tx)}
       ${status ? tx`where p.status = ${status}` : tx``}
       order by (p.status = 'unverified') desc, p.program_type, p.name`,
  );
  return rows.map(adminDto);
}

const ADMIN_SELECT = (tx: Tx) => tx`
      select p.*, coalesce(nullif(pr.display_name, ''), pr.full_name) as verified_by_name,
             (select count(*)::int from public.program_issue_reports r where r.program_id = p.id and r.status = 'open') as open_reports
        from public.financial_assistance_programs p left join public.profiles pr on pr.id = p.verified_by`;

async function adminOne(tx: Tx, id: string): Promise<ProgramRow> {
  const [r] = await tx<ProgramRow[]>`${ADMIN_SELECT(tx)} where p.id = ${id}`;
  if (!r) throw new AppError('NOT_FOUND');
  return r;
}

const programCols = (i: z.output<typeof programWriteSchema>) => ({
  slug: i.slug,
  name: i.name,
  organization: i.organization,
  program_type: i.programType,
  description: i.description,
  website_url: i.websiteUrl,
  application_url: i.applicationUrl ?? null,
  phone: i.phone,
  email: i.email ?? null,
  address: i.address,
  city: i.city,
  state: i.state ?? null,
  latitude: i.latitude ?? null,
  longitude: i.longitude ?? null,
  coverage_scope: i.coverageScope,
  service_states: i.serviceStates,
  service_radius_miles: i.serviceRadiusMiles ?? null,
  eligibility: i.eligibility,
  application_requirements: i.applicationRequirements,
  species: i.species,
  source_urls: i.sourceUrls,
  verification_notes: i.verificationNotes,
});

export async function adminSaveProgram(
  ctx: AuthContext,
  id: string | null,
  input: z.output<typeof programWriteSchema>,
): Promise<AdminProgramDto> {
  await requireEditor(ctx, { fresh: true });
  const row = await withService(async (tx) => {
    const cols = programCols(input);
    // Any edit to a listing sends it back for verification.
    const [r] = id
      ? await tx<
          ProgramRow[]
        >`update public.financial_assistance_programs set ${tx({ ...cols, status: 'unverified', last_verified_at: null, verified_by: null })} where id = ${id} returning *`
      : await tx<
          ProgramRow[]
        >`insert into public.financial_assistance_programs ${tx({ ...cols, status: 'unverified' })} returning *`;
    if (!r) throw new AppError('NOT_FOUND');
    return adminOne(tx, r.id);
  });
  return adminDto(row);
}

export async function adminSetProgramStatus(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof programVerifySchema>,
): Promise<AdminProgramDto> {
  await requireEditor(ctx, { fresh: true });
  const row = await withService(async (tx) => {
    const next = { verify: 'active', pause: 'paused', retire: 'retired', unverify: 'unverified' }[
      input.action
    ];
    const [r] = await tx<ProgramRow[]>`
      update public.financial_assistance_programs
         set status = ${next},
             last_verified_at = ${input.action === 'verify' ? now() : input.action === 'unverify' ? null : tx`last_verified_at`},
             verified_by = ${input.action === 'verify' ? ctx.userId : input.action === 'unverify' ? null : tx`verified_by`},
             verification_notes = coalesce(${input.notes ?? null}, verification_notes)
       where id = ${id} returning *`;
    if (!r) throw new AppError('NOT_FOUND');
    return adminOne(tx, r.id);
  });
  return adminDto(row);
}

export async function adminListReports(ctx: AuthContext): Promise<IssueReportDto[]> {
  await requireEditor(ctx);
  const rows = await withService(
    (tx) => tx<
      {
        id: string;
        program_id: string;
        name: string;
        kind: string;
        note: string | null;
        status: IssueReportDto['status'];
        created_at: Date;
      }[]
    >`
      select r.id, r.program_id, p.name, r.kind, r.note, r.status, r.created_at from public.program_issue_reports r
        join public.financial_assistance_programs p on p.id = r.program_id
       order by (r.status = 'open') desc, r.created_at desc limit 200`,
  );
  return rows.map((r) => ({
    id: r.id,
    programId: r.program_id,
    programName: r.name,
    kind: r.kind,
    note: r.note,
    status: r.status,
    createdAt: iso(r.created_at)!,
  }));
}

export async function adminResolveReport(
  ctx: AuthContext,
  id: string,
  status: 'resolved' | 'dismissed',
): Promise<void> {
  await requireEditor(ctx, { fresh: true });
  await withService(async (tx) => {
    const r =
      await tx`update public.program_issue_reports set status = ${status}, resolved_by = ${ctx.userId}, resolved_at = ${now()} where id = ${id} returning id`;
    if (!r.length) throw new AppError('NOT_FOUND');
  });
}
