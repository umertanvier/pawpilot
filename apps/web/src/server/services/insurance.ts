import 'server-only';
import { PDFDocument } from 'pdf-lib';
import {
  AppError,
  CLAIM_DOC_ROLE_LABEL,
  CLAIM_PACK_NOTICE,
  CLAIM_STATUS_LABEL,
  DOCUMENT_TYPE_LABEL,
  INSURANCE_NOTICE,
  claimChecklist,
  formatMoney,
  zonedTimeToUtc,
  type ClaimDocRole,
  type ClaimDocumentDto,
  type ClaimDto,
  type PolicyDto,
  type claimCreateSchema,
  type claimPackSchema,
  type claimUpdateSchema,
  type policyCreateSchema,
  type policyUpdateSchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser, type Tx } from '../db';
import { fileStore } from '../storage';
import {
  dateStr,
  iso,
  moneyHousehold,
  num,
  petIn,
  requireFeature,
  requireMoney,
  visibleDocuments,
} from './money-common';
import { saveReminder } from './reminders';
import { TextPdf, pdfSafe } from './text-pdf';

type PolicyCreate = z.output<typeof policyCreateSchema>;
type PolicyUpdate = z.output<typeof policyUpdateSchema>;
const INSURANCE_MSG = 'The insurance organizer is part of the Family plan.';
const CLAIM_MSG = 'Insurance claims and the Claim Pack Builder are part of the Family plan.';

// ── Policies ───────────────────────────────────────────────────────────────
type PolicyRow = {
  id: string;
  household_id: string;
  pet_id: string;
  pet_name: string;
  insurer_name: string;
  plan_name: string | null;
  policy_number: string | null;
  start_date: Date | null;
  renewal_date: Date | null;
  premium_cents: string | null;
  premium_interval: PolicyDto['premiumInterval'];
  deductible_cents: string | null;
  deductible_type: PolicyDto['deductibleType'];
  reimbursement_rate_pct: string | null;
  annual_limit_cents: string | null;
  coverage_details: string | null;
  reimbursement_info: string | null;
  notes: string | null;
  status: 'active' | 'ended';
  renewal_lead_days: number;
  renewal_reminder_id: string | null;
  reminder_active: boolean | null;
  insurer_contact_id: string | null;
  provenance: string;
  claim_count: number;
  can_edit: boolean;
  created_at: Date;
  updated_at: Date;
};

async function policyDto(tx: Tx, rows: PolicyRow[]): Promise<PolicyDto[]> {
  const docs = rows.length
    ? await tx<{ policy_id: string; id: string; title: string }[]>`
        select pd.policy_id, d.id, d.title from public.insurance_policy_documents pd
          join public.pet_documents d on d.id = pd.document_id
         where pd.policy_id = any(${rows.map((r) => r.id)}) order by d.document_date desc nulls last`
    : [];
  return rows.map((r) => ({
    id: r.id,
    petId: r.pet_id,
    petName: r.pet_name,
    insurerName: r.insurer_name,
    planName: r.plan_name,
    policyNumber: r.policy_number,
    startDate: dateStr(r.start_date),
    renewalDate: dateStr(r.renewal_date),
    premiumCents: num(r.premium_cents),
    premiumInterval: r.premium_interval,
    deductibleCents: num(r.deductible_cents),
    deductibleType: r.deductible_type,
    reimbursementRatePct: num(r.reimbursement_rate_pct),
    annualLimitCents: num(r.annual_limit_cents),
    coverageDetails: r.coverage_details,
    reimbursementInfo: r.reimbursement_info,
    notes: r.notes,
    status: r.status,
    remindRenewal: Boolean(r.renewal_reminder_id && r.reminder_active),
    renewalLeadDays: r.renewal_lead_days,
    insurerContactId: r.insurer_contact_id,
    documents: docs.filter((d) => d.policy_id === r.id).map((d) => ({ id: d.id, title: d.title })),
    claimCount: r.claim_count,
    provenance: r.provenance,
    canEdit: r.can_edit,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
  }));
}

const POLICY_SELECT = (tx: Tx) => tx`
  ip.*, p.name as pet_name, rm.active as reminder_active,
  (select count(*)::int from public.insurance_claims c where c.policy_id = ip.id) as claim_count,
  public.pp_has_pet_perm(ip.pet_id, 'manage_expenses') as can_edit
  from public.insurance_policies ip
  join public.pets p on p.id = ip.pet_id
  left join public.reminders rm on rm.id = ip.renewal_reminder_id`;

export async function listPolicies(
  ctx: AuthContext,
  q: { householdId?: string; petId?: string } = {},
): Promise<PolicyDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, q.householdId);
    const rows = await tx<PolicyRow[]>`
      select ${POLICY_SELECT(tx)} where ip.household_id = ${h.id} ${q.petId ? tx`and ip.pet_id = ${q.petId}` : tx``}
       order by (ip.status = 'active') desc, p.name, ip.renewal_date nulls last`;
    return policyDto(tx, rows);
  });
}

async function onePolicy(tx: Tx, id: string): Promise<PolicyDto> {
  const rows = await tx<PolicyRow[]>`select ${POLICY_SELECT(tx)} where ip.id = ${id}`;
  if (!rows.length) throw new AppError('NOT_FOUND', 'We couldn’t find that policy.');
  return (await policyDto(tx, rows))[0]!;
}
export const getPolicy = (ctx: AuthContext, id: string) => withUser(ctx, (tx) => onePolicy(tx, id));

async function syncRenewalReminder(tx: Tx, policyId: string, remind: boolean) {
  const [p] = await tx<
    {
      household_id: string;
      pet_id: string;
      pet_name: string;
      insurer_name: string;
      renewal_date: Date | null;
      renewal_lead_days: number;
      status: string;
      renewal_reminder_id: string | null;
      created_by: string | null;
      timezone: string;
    }[]
  >`select ip.household_id, ip.pet_id, p.name as pet_name, ip.insurer_name, ip.renewal_date, ip.renewal_lead_days, ip.status,
           ip.renewal_reminder_id, ip.created_by, h.timezone
      from public.insurance_policies ip join public.pets p on p.id = ip.pet_id join public.households h on h.id = ip.household_id
     where ip.id = ${policyId}`;
  if (!p) return;
  const want = remind && p.status === 'active' && p.renewal_date;
  if (!want) {
    if (p.renewal_reminder_id)
      await tx`update public.reminders set active = false where id = ${p.renewal_reminder_id}`;
    return;
  }
  const date = dateStr(p.renewal_date)!;
  const id = await saveReminder(tx, p.renewal_reminder_id, {
    householdId: p.household_id,
    petId: p.pet_id,
    sourceType: 'insurance_renewal',
    sourceId: policyId,
    category: 'money',
    title: `${p.insurer_name} policy for ${p.pet_name}`,
    body: 'Check the renewal terms and premium with your insurer.',
    rrule: null,
    times: [],
    startDate: date,
    dtstart: zonedTimeToUtc(date, '09:00', p.timezone),
    timezone: p.timezone,
    leadMinutes: [p.renewal_lead_days * 1440],
    active: true,
    recipients: [],
  });
  if (id !== p.renewal_reminder_id)
    await tx`update public.insurance_policies set renewal_reminder_id = ${id} where id = ${policyId}`;
}

async function linkPolicyDocs(
  tx: Tx,
  householdId: string,
  policyId: string,
  petId: string,
  ids: string[],
) {
  const docs = await visibleDocuments(tx, ids);
  for (const id of ids) {
    const d = docs.get(id);
    if (!d || d.pet_id !== petId)
      throw new AppError(
        'VALIDATION_FAILED',
        'One of those documents isn’t available for this pet.',
      );
  }
  await tx`delete from public.insurance_policy_documents where policy_id = ${policyId} and not (document_id = any(${ids}))`;
  for (const id of ids)
    await tx`insert into public.insurance_policy_documents (household_id, policy_id, document_id)
             values (${householdId}, ${policyId}, ${id}) on conflict do nothing`;
}

const policyCols = (i: Partial<PolicyCreate>) => {
  const map: [keyof PolicyCreate, string][] = [
    ['insurerName', 'insurer_name'],
    ['planName', 'plan_name'],
    ['policyNumber', 'policy_number'],
    ['startDate', 'start_date'],
    ['renewalDate', 'renewal_date'],
    ['premiumCents', 'premium_cents'],
    ['premiumInterval', 'premium_interval'],
    ['deductibleCents', 'deductible_cents'],
    ['deductibleType', 'deductible_type'],
    ['reimbursementRatePct', 'reimbursement_rate_pct'],
    ['annualLimitCents', 'annual_limit_cents'],
    ['coverageDetails', 'coverage_details'],
    ['reimbursementInfo', 'reimbursement_info'],
    ['notes', 'notes'],
    ['status', 'status'],
    ['renewalLeadDays', 'renewal_lead_days'],
    ['insurerContactId', 'insurer_contact_id'],
  ];
  const cols: Record<string, unknown> = {};
  for (const [k, c] of map) if (i[k] !== undefined) cols[c] = i[k] ?? null;
  return cols;
};

export async function createPolicy(ctx: AuthContext, input: PolicyCreate): Promise<PolicyDto> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { household_id: string }[]
    >`select household_id from public.pets where id = ${input.petId}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    await requireFeature(tx, pet.household_id, 'insurance', INSURANCE_MSG);
    await requireMoney(tx, pet.household_id, input.petId, 'view_insurance');
    await requireMoney(tx, pet.household_id, input.petId, 'manage_expenses');
    const id = crypto.randomUUID();
    const fromDoc = input.fromReadyDocumentId ?? null;
    await tx`insert into public.insurance_policies ${tx({
      id,
      household_id: pet.household_id,
      pet_id: input.petId,
      ...policyCols(input),
      provenance: fromDoc ? 'document_confirmed' : 'owner_entered',
      source_document_id: fromDoc,
    })}`;
    const docIds = [...new Set([...(input.documentIds ?? []), ...(fromDoc ? [fromDoc] : [])])];
    if (docIds.length) await linkPolicyDocs(tx, pet.household_id, id, input.petId, docIds);
    if (fromDoc)
      await tx`update public.confirmed_items set status = 'applied', applied_table = 'insurance_policies', applied_id = ${id}
                where document_id = ${fromDoc} and status = 'awaiting_feature' and kind = 'insurance'`;
    await syncRenewalReminder(tx, id, input.remindRenewal);
    return onePolicy(tx, id);
  });
}

export async function updatePolicy(
  ctx: AuthContext,
  id: string,
  input: PolicyUpdate,
): Promise<PolicyDto> {
  return withUser(ctx, async (tx) => {
    const cur = await onePolicy(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this policy.');
    const cols = policyCols(input);
    if (Object.keys(cols).length)
      await tx`update public.insurance_policies set ${tx(cols)} where id = ${id}`;
    if (input.documentIds) {
      const [p] = await tx<
        { household_id: string }[]
      >`select household_id from public.insurance_policies where id = ${id}`;
      await linkPolicyDocs(tx, p!.household_id, id, cur.petId, input.documentIds);
    }
    await syncRenewalReminder(tx, id, input.remindRenewal ?? cur.remindRenewal);
    return onePolicy(tx, id);
  });
}

export async function deletePolicy(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const cur = await onePolicy(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to delete this policy.');
    const [p] = await tx<
      { renewal_reminder_id: string | null }[]
    >`select renewal_reminder_id from public.insurance_policies where id = ${id}`;
    await tx`delete from public.insurance_policies where id = ${id}`;
    if (p?.renewal_reminder_id)
      await tx`delete from public.reminders where id = ${p.renewal_reminder_id}`;
  });
}

// ── Claims ─────────────────────────────────────────────────────────────────
type ClaimRow = {
  id: string;
  pet_id: string;
  pet_name: string;
  policy_id: string | null;
  insurer_name: string | null;
  policy_number: string | null;
  title: string;
  claim_reference: string | null;
  claim_date: Date | null;
  incident_date: Date | null;
  claimed_amount_cents: string | null;
  reimbursed_amount_cents: string | null;
  status: ClaimDto['status'];
  status_updated_at: Date;
  notes: string | null;
  can_edit: boolean;
  created_at: Date;
  updated_at: Date;
};
const CLAIM_SELECT = (tx: Tx) => tx`
  c.id, c.pet_id, p.name as pet_name, c.policy_id, ip.insurer_name, ip.policy_number, c.title, c.claim_reference,
  c.claim_date, c.incident_date, c.claimed_amount_cents, c.reimbursed_amount_cents, c.status, c.status_updated_at, c.notes,
  public.pp_has_pet_perm(c.pet_id, 'manage_expenses') as can_edit, c.created_at, c.updated_at
  from public.insurance_claims c
  join public.pets p on p.id = c.pet_id
  left join public.insurance_policies ip on ip.id = c.policy_id`;

async function claimDocs(tx: Tx, claimIds: string[]): Promise<Map<string, ClaimDocumentDto[]>> {
  const rows = claimIds.length
    ? await tx<
        {
          claim_id: string;
          document_id: string;
          title: string;
          document_type: string | null;
          document_date: Date | null;
          mime_type: string;
          page_count: number | null;
          role: ClaimDocRole;
          sort_order: number;
          checklist_done: boolean;
        }[]
      >`select cd.claim_id, cd.document_id, d.title, d.document_type::text, d.document_date, d.mime_type, d.page_count, cd.role, cd.sort_order, cd.checklist_done
          from public.claim_documents cd join public.pet_documents d on d.id = cd.document_id
         where cd.claim_id = any(${claimIds}) order by cd.sort_order, d.document_date nulls last`
    : [];
  const m = new Map<string, ClaimDocumentDto[]>();
  for (const r of rows) {
    const list = m.get(r.claim_id) ?? [];
    list.push({
      documentId: r.document_id,
      title: r.title,
      documentType: r.document_type,
      documentDate: dateStr(r.document_date),
      mimeType: r.mime_type,
      pageCount: r.page_count,
      role: r.role,
      sortOrder: r.sort_order,
      checklistDone: r.checklist_done,
    });
    m.set(r.claim_id, list);
  }
  return m;
}
async function claimDtos(tx: Tx, rows: ClaimRow[]): Promise<ClaimDto[]> {
  const docs = await claimDocs(
    tx,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    id: r.id,
    petId: r.pet_id,
    petName: r.pet_name,
    policyId: r.policy_id,
    insurerName: r.insurer_name,
    policyNumber: r.policy_number,
    title: r.title,
    claimReference: r.claim_reference,
    claimDate: dateStr(r.claim_date),
    incidentDate: dateStr(r.incident_date),
    claimedAmountCents: num(r.claimed_amount_cents),
    reimbursedAmountCents: num(r.reimbursed_amount_cents),
    status: r.status,
    statusUpdatedAt: iso(r.status_updated_at)!,
    notes: r.notes,
    documents: docs.get(r.id) ?? [],
    canEdit: r.can_edit,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
  }));
}

export async function listClaims(
  ctx: AuthContext,
  q: { householdId?: string; petId?: string; policyId?: string } = {},
): Promise<ClaimDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, q.householdId);
    const rows = await tx<ClaimRow[]>`
      select ${CLAIM_SELECT(tx)} where c.household_id = ${h.id}
        ${q.petId ? tx`and c.pet_id = ${q.petId}` : tx``} ${q.policyId ? tx`and c.policy_id = ${q.policyId}` : tx``}
       order by coalesce(c.claim_date, c.created_at::date) desc`;
    return claimDtos(tx, rows);
  });
}

async function oneClaim(tx: Tx, id: string): Promise<ClaimDto> {
  const rows = await tx<ClaimRow[]>`select ${CLAIM_SELECT(tx)} where c.id = ${id}`;
  if (!rows.length) throw new AppError('NOT_FOUND', 'We couldn’t find that claim.');
  return (await claimDtos(tx, rows))[0]!;
}
export const getClaim = (ctx: AuthContext, id: string) => withUser(ctx, (tx) => oneClaim(tx, id));

const claimCols = (i: Partial<z.output<typeof claimCreateSchema>>) => {
  const map: [keyof z.output<typeof claimCreateSchema>, string][] = [
    ['policyId', 'policy_id'],
    ['title', 'title'],
    ['claimReference', 'claim_reference'],
    ['claimDate', 'claim_date'],
    ['incidentDate', 'incident_date'],
    ['claimedAmountCents', 'claimed_amount_cents'],
    ['reimbursedAmountCents', 'reimbursed_amount_cents'],
    ['status', 'status'],
    ['notes', 'notes'],
  ];
  const cols: Record<string, unknown> = {};
  for (const [k, c] of map) if (i[k] !== undefined) cols[c] = i[k] ?? null;
  return cols;
};

export async function createClaim(
  ctx: AuthContext,
  input: z.output<typeof claimCreateSchema>,
): Promise<ClaimDto> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { household_id: string }[]
    >`select household_id from public.pets where id = ${input.petId}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    await requireFeature(tx, pet.household_id, 'claimPack', CLAIM_MSG);
    await requireMoney(tx, pet.household_id, input.petId, 'view_insurance');
    await requireMoney(tx, pet.household_id, input.petId, 'manage_expenses');
    const id = crypto.randomUUID();
    await tx`insert into public.insurance_claims ${tx({ id, household_id: pet.household_id, pet_id: input.petId, ...claimCols(input) })}`;
    return oneClaim(tx, id);
  });
}

export async function updateClaim(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof claimUpdateSchema>,
): Promise<ClaimDto> {
  return withUser(ctx, async (tx) => {
    const cur = await oneClaim(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this claim.');
    const cols = claimCols(input);
    if (Object.keys(cols).length)
      await tx`update public.insurance_claims set ${tx(cols)} where id = ${id}`;
    return oneClaim(tx, id);
  });
}

export async function deleteClaim(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const cur = await oneClaim(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to delete this claim.');
    await tx`delete from public.insurance_claims where id = ${id}`;
  });
}

/** Choose and order the documents in a claim pack. */
export async function setClaimDocuments(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof claimPackSchema>,
): Promise<ClaimDto> {
  return withUser(ctx, async (tx) => {
    const cur = await oneClaim(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this claim.');
    const ids = input.documents.map((d) => d.documentId);
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'Each document can be in the pack once.');
    const docs = await visibleDocuments(tx, ids);
    for (const d of input.documents)
      if (!docs.get(d.documentId) || docs.get(d.documentId)!.pet_id !== cur.petId)
        throw new AppError(
          'VALIDATION_FAILED',
          'Claim packs can only include this pet’s documents.',
        );
    const ordered =
      input.order === 'chronological'
        ? [...input.documents].sort((a, b) =>
            (docs.get(a.documentId)!.document_date ?? '9999').localeCompare(
              docs.get(b.documentId)!.document_date ?? '9999',
            ),
          )
        : input.documents;
    const [c] = await tx<
      { household_id: string }[]
    >`select household_id from public.insurance_claims where id = ${id}`;
    await tx`delete from public.claim_documents where claim_id = ${id}`;
    let i = 0;
    for (const d of ordered)
      await tx`insert into public.claim_documents (household_id, claim_id, document_id, role, sort_order, checklist_done)
               values (${c!.household_id}, ${id}, ${d.documentId}, ${d.role}, ${i++}, ${d.checklistDone})`;
    return oneClaim(tx, id);
  });
}

/** Documents of the pet that could go in the pack, with suggested roles. */
export async function claimCandidates(ctx: AuthContext, id: string) {
  return withUser(ctx, async (tx) => {
    const cur = await oneClaim(tx, id);
    const rows = await tx<
      {
        id: string;
        title: string;
        document_type: string | null;
        document_date: Date | null;
        mime_type: string;
        page_count: number | null;
      }[]
    >`
      select id, title, document_type::text, document_date, mime_type, page_count from public.pet_documents
       where pet_id = ${cur.petId} and archived_at is null and status <> 'failed' order by document_date desc nulls last, created_at desc limit 200`;
    const role = (t: string | null): ClaimDocRole =>
      t === 'vet_invoice'
        ? 'invoice'
        : t === 'prescription' || t === 'medication_instructions'
          ? 'prescription'
          : t &&
              [
                'discharge_summary',
                'visit_summary',
                'lab_report',
                'blood_test',
                'imaging',
                'treatment_plan',
              ].includes(t)
            ? 'medical_record'
            : 'other';
    return rows.map((r) => ({
      documentId: r.id,
      title: r.title,
      documentType: r.document_type,
      documentDate: dateStr(r.document_date),
      mimeType: r.mime_type,
      pageCount: r.page_count,
      suggestedRole: role(r.document_type),
      inPack: cur.documents.some((d) => d.documentId === r.id),
    }));
  });
}

// ── Claim pack PDF ──────────────────────────────────────────────────────────
export async function appendDocument(
  out: PDFDocument,
  bytes: Uint8Array,
  mime: string,
): Promise<{ ok: true; pages: number } | { ok: false; reason: string }> {
  try {
    if (mime === 'application/pdf') {
      const src = await PDFDocument.load(bytes, { updateMetadata: false });
      const pages = await out.copyPages(src, src.getPageIndices());
      for (const p of pages) out.addPage(p);
      return { ok: true, pages: pages.length };
    }
    const img = mime === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
    const W = 612;
    const H = 792;
    const scale = Math.min((W - 72) / img.width, (H - 72) / img.height, 1);
    const page = out.addPage([W, H]);
    page.drawImage(img, {
      x: (W - img.width * scale) / 2,
      y: (H - img.height * scale) / 2,
      width: img.width * scale,
      height: img.height * scale,
    });
    return { ok: true, pages: 1 };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    return {
      ok: false,
      reason: /encrypt/i.test(msg)
        ? 'It’s password-protected — attach it separately.'
        : 'It couldn’t be read — attach it separately.',
    };
  }
}

export async function claimPackPdf(
  ctx: AuthContext,
  id: string,
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { claim, files, owner } = await withUser(ctx, async (tx) => {
    const claim = await oneClaim(tx, id);
    const [h] = await tx<{ owner: string | null }[]>`
      select coalesce(nullif(mp.display_name, ''), mp.full_name) as owner from public.insurance_claims c
        join public.households h on h.id = c.household_id left join public.member_profiles mp on mp.id = h.owner_id where c.id = ${id}`;
    const docs = await visibleDocuments(
      tx,
      claim.documents.map((d) => d.documentId),
    );
    return { claim, files: docs, owner: h?.owner ?? null };
  });
  if (!claim.documents.length)
    throw new AppError('VALIDATION_FAILED', 'Add at least one document to the pack first.');
  // Build the documents first so the index can show their page numbers.
  const body = await PDFDocument.create();
  const index: {
    title: string;
    role: string;
    date: string | null;
    start: number | null;
    note: string | null;
  }[] = [];
  for (const d of claim.documents) {
    const f = files.get(d.documentId);
    const bytes = f ? await fileStore().get('pet-documents', f.storage_path) : null;
    const before = body.getPageCount();
    const r = bytes
      ? await appendDocument(body, bytes, d.mimeType)
      : { ok: false as const, reason: 'The file is missing.' };
    index.push({
      title: d.title,
      role: CLAIM_DOC_ROLE_LABEL[d.role],
      date: d.documentDate,
      start: r.ok ? before + 1 : null,
      note: r.ok ? null : r.reason,
    });
  }

  const cover = async (offset: number) => {
    const pdf = await TextPdf.create(`Claim pack - ${claim.title}`);
    pdf.text('Insurance claim pack', { size: 20, bold: true });
    pdf.text(`${claim.title} - ${claim.petName}`, { size: 13, bold: true, gap: 4 });
    const facts: [string, string | null][] = [
      ['Pet', claim.petName],
      ['Policyholder', owner],
      ['Insurer', claim.insurerName],
      ['Policy number', claim.policyNumber],
      ['Claim reference', claim.claimReference],
      ['Date of incident or illness', claim.incidentDate],
      [
        'Amount claimed',
        claim.claimedAmountCents != null ? formatMoney(claim.claimedAmountCents) : null,
      ],
      ['Status', CLAIM_STATUS_LABEL[claim.status]],
    ];
    for (const [k, v] of facts) if (v) pdf.text(`${k}: ${v}`);
    pdf.text(`Prepared ${now().toISOString().slice(0, 10)} with PawPilot. ${CLAIM_PACK_NOTICE}`, {
      muted: true,
      size: 9,
      gap: 6,
    });
    pdf.heading('Checklist');
    for (const c of claimChecklist(claim.documents))
      pdf.text(`[${c.done ? 'x' : ' '}] ${c.label}`, { indent: 6 });
    pdf.text(INSURANCE_NOTICE, { muted: true, size: 9 });
    pdf.heading('Documents in this pack');
    pdf.table(
      ['#', 'Document', 'Type', 'Date', 'Page'],
      index.map((x, i) => [
        String(i + 1),
        x.title + (x.note ? ` - not included: ${x.note}` : ''),
        x.role,
        x.date ?? '',
        x.start == null ? '-' : String(offset + x.start),
      ]),
      [0.06, 0.46, 0.2, 0.15, 0.13],
    );
    pdf.footer(`Claim pack - ${pdfSafe(claim.petName)}`);
    return PDFDocument.load(await pdf.save());
  };
  // The cover's own length decides where each document starts.
  const draft = await cover(0);
  const final = await cover(draft.getPageCount());

  const out = await PDFDocument.create();
  out.setTitle(pdfSafe(`Claim pack - ${claim.title}`));
  out.setProducer('PawPilot');
  for (const p of await out.copyPages(final, final.getPageIndices())) out.addPage(p);
  for (const p of await out.copyPages(body, body.getPageIndices())) out.addPage(p);
  const safe =
    claim.title
      .replace(/[^\w .()-]+/g, '')
      .trim()
      .slice(0, 60) || 'claim';
  return { bytes: await out.save(), filename: `Claim pack - ${safe}.pdf` };
}

export const documentTypeLabel = (t: string | null) =>
  t ? ((DOCUMENT_TYPE_LABEL as Record<string, string>)[t] ?? t) : 'Document';
export { petIn };
