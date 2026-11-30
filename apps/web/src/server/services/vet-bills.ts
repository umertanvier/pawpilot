import 'server-only';
import {
  AppError,
  BILL_COPY,
  DOC_KIND_LABEL,
  ITEM_CATEGORY_LABEL,
  checkBillSafety,
  checkTotals,
  classifyCharge,
  compareEstimates,
  computeOutOfPocket,
  diffEstimateInvoice,
  explainItems,
  findPossibleDuplicates,
  formatMoney,
  generateQuestions,
  looksUrgent,
  type BillAnalysisDto,
  type BillDocKind,
  type BillItemInput,
  type BillRescueOverviewDto,
  type ComparableEstimate,
  type ComparisonDto,
  type CostCaseDto,
  type EstimateDto,
  type EstimateItemDto,
  type Figure,
  type ItemCategory,
  type ItemExplanation,
  type QuestionListDto,
  type VetQuestion,
  type comparisonCreateSchema,
  type comparisonUpdateSchema,
  type costCaseSchema,
  type costCaseUpdateSchema,
  type estimateCreateSchema,
  type estimateUpdateSchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import { aiProvider } from '../ai/provider';
import { assertWithinBudget, consumeQuota, logAiUsage, refundQuota } from '../ai/usage';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { env } from '../env';
import { withService, withUser, type Tx } from '../db';
import { listApplications } from './assistance';
import { confirmedLines } from './expenses';
import {
  dateStr,
  dollarsToCents,
  iso,
  moneyHousehold,
  num,
  planFeature,
  requireFeature,
  requireMoney,
} from './money-common';
import { TextPdf } from './text-pdf';

const VBR_MSG = 'Vet Bill Rescue is part of the Plus and Family plans.';
export const BILL_PROMPT_VERSION = 'bill-explain-2026-11-19';

// ── Estimates ──────────────────────────────────────────────────────────────
type EstRow = {
  id: string;
  household_id: string;
  pet_id: string;
  pet_name: string;
  doc_kind: BillDocKind;
  title: string | null;
  document_id: string | null;
  document_title: string | null;
  clinic_name: string | null;
  clinic_contact_id: string | null;
  document_date: Date | null;
  subtotal_cents: string | null;
  tax_cents: string | null;
  fees_cents: string | null;
  discount_cents: string | null;
  total_cents: string | null;
  total_low_cents: string | null;
  total_high_cents: string | null;
  payment_terms: string | null;
  exclusions: string | null;
  notes: string | null;
  provenance: string;
  confirmed: boolean;
  confirmed_at: Date | null;
  related_estimate_id: string | null;
  can_edit: boolean;
  created_at: Date;
  updated_at: Date;
};
type ItemRow = {
  id: string;
  estimate_id: string;
  line_no: number;
  description_verbatim: string;
  category: ItemCategory;
  quantity: string | null;
  unit_price_cents: string | null;
  amount_cents: string | null;
  amount_low_cents: string | null;
  amount_high_cents: string | null;
  is_optional: boolean | null;
  is_declined: boolean | null;
  provenance: string;
  confidence: string | null;
};
const EST_SELECT = (tx: Tx) => tx`
  e.*, p.name as pet_name, d.title as document_title,
  public.pp_has_pet_perm(e.pet_id, 'manage_expenses') as can_edit
  from public.vet_estimates e join public.pets p on p.id = e.pet_id
  left join public.pet_documents d on d.id = e.document_id`;

const itemDto = (r: ItemRow): EstimateItemDto => ({
  id: r.id,
  lineNo: r.line_no,
  description: r.description_verbatim,
  category: r.category,
  quantity: num(r.quantity),
  unitPriceCents: num(r.unit_price_cents),
  amountCents: num(r.amount_cents),
  amountLowCents: num(r.amount_low_cents),
  amountHighCents: num(r.amount_high_cents),
  isOptional: r.is_optional,
  isDeclined: r.is_declined,
  provenance: r.provenance,
  confidence: num(r.confidence),
});
export const toBillItems = (items: EstimateItemDto[]): BillItemInput[] =>
  items.map((i) => ({
    id: i.id,
    lineNo: i.lineNo,
    description: i.description,
    category: i.category,
    quantity: i.quantity,
    unitPriceCents: i.unitPriceCents,
    amountCents: i.amountCents,
    amountLowCents: i.amountLowCents,
    amountHighCents: i.amountHighCents,
    isOptional: i.isOptional || i.isDeclined,
  }));

async function estimateDtos(tx: Tx, rows: EstRow[]): Promise<EstimateDto[]> {
  const items = rows.length
    ? await tx<
        ItemRow[]
      >`select * from public.vet_estimate_items where estimate_id = any(${rows.map((r) => r.id)}) order by line_no`
    : [];
  return rows.map((r) => {
    const its = items.filter((i) => i.estimate_id === r.id).map(itemDto);
    const totals = {
      totalCents: num(r.total_cents),
      totalLowCents: num(r.total_low_cents),
      totalHighCents: num(r.total_high_cents),
      items: toBillItems(its),
    };
    return {
      id: r.id,
      petId: r.pet_id,
      petName: r.pet_name,
      docKind: r.doc_kind,
      title: r.title,
      label:
        r.title ||
        [r.clinic_name, DOC_KIND_LABEL[r.doc_kind]].filter(Boolean).join(' · ') ||
        DOC_KIND_LABEL[r.doc_kind],
      documentId: r.document_id,
      documentTitle: r.document_title,
      clinicName: r.clinic_name,
      clinicContactId: r.clinic_contact_id,
      documentDate: dateStr(r.document_date),
      subtotalCents: num(r.subtotal_cents),
      taxCents: num(r.tax_cents),
      feesCents: num(r.fees_cents),
      discountCents: num(r.discount_cents),
      totalCents: totals.totalCents,
      totalLowCents: totals.totalLowCents,
      totalHighCents: totals.totalHighCents,
      paymentTerms: r.payment_terms,
      exclusions: r.exclusions,
      notes: r.notes,
      provenance: r.provenance,
      confirmed: r.confirmed,
      confirmedAt: iso(r.confirmed_at),
      relatedEstimateId: r.related_estimate_id,
      items: its,
      totalsCheck: checkTotals(totals),
      urgent: looksUrgent([r.title ?? '', r.notes ?? '', ...its.map((i) => i.description)]),
      canEdit: r.can_edit,
      createdAt: iso(r.created_at)!,
      updatedAt: iso(r.updated_at)!,
    };
  });
}

export async function listEstimates(
  ctx: AuthContext,
  q: { householdId?: string; petId?: string } = {},
): Promise<EstimateDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, q.householdId);
    const rows = await tx<EstRow[]>`
      select ${EST_SELECT(tx)} where e.household_id = ${h.id} ${q.petId ? tx`and e.pet_id = ${q.petId}` : tx``}
       order by coalesce(e.document_date, e.created_at::date) desc, e.created_at desc`;
    return estimateDtos(tx, rows);
  });
}

async function oneEstimate(tx: Tx, id: string): Promise<EstimateDto> {
  const rows = await tx<EstRow[]>`select ${EST_SELECT(tx)} where e.id = ${id}`;
  if (!rows.length) throw new AppError('NOT_FOUND', 'We couldn’t find that estimate.');
  return (await estimateDtos(tx, rows))[0]!;
}
export const getEstimate = (ctx: AuthContext, id: string) =>
  withUser(ctx, (tx) => oneEstimate(tx, id));

type ItemInput = z.output<typeof estimateCreateSchema>['items'][number];
async function writeItems(
  tx: Tx,
  householdId: string,
  estimateId: string,
  items: ItemInput[],
  provenance = 'owner_entered',
) {
  await tx`delete from public.vet_estimate_items where estimate_id = ${estimateId}`;
  let n = 1;
  for (const it of items)
    await tx`insert into public.vet_estimate_items ${tx({
      household_id: householdId,
      estimate_id: estimateId,
      line_no: n++,
      description_verbatim: it.description,
      category: it.category ?? classifyCharge(it.description),
      quantity: it.quantity ?? null,
      unit_price_cents: it.unitPriceCents ?? null,
      amount_cents: it.amountCents ?? null,
      amount_low_cents: it.amountLowCents ?? null,
      amount_high_cents: it.amountHighCents ?? null,
      is_optional: it.isOptional ?? null,
      is_declined: it.isDeclined ?? null,
      provenance,
      confirmed: true,
    })}`;
}

const estCols = (i: Partial<z.output<typeof estimateCreateSchema>>) => {
  const map: [keyof z.output<typeof estimateCreateSchema>, string][] = [
    ['docKind', 'doc_kind'],
    ['title', 'title'],
    ['documentId', 'document_id'],
    ['clinicName', 'clinic_name'],
    ['clinicContactId', 'clinic_contact_id'],
    ['documentDate', 'document_date'],
    ['subtotalCents', 'subtotal_cents'],
    ['taxCents', 'tax_cents'],
    ['feesCents', 'fees_cents'],
    ['discountCents', 'discount_cents'],
    ['totalCents', 'total_cents'],
    ['totalLowCents', 'total_low_cents'],
    ['totalHighCents', 'total_high_cents'],
    ['paymentTerms', 'payment_terms'],
    ['exclusions', 'exclusions'],
    ['notes', 'notes'],
    ['relatedEstimateId', 'related_estimate_id'],
  ];
  const cols: Record<string, unknown> = {};
  for (const [k, c] of map) if (i[k] !== undefined) cols[c] = i[k] ?? null;
  return cols;
};

export async function createEstimate(
  ctx: AuthContext,
  input: z.output<typeof estimateCreateSchema>,
): Promise<EstimateDto> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { household_id: string }[]
    >`select household_id from public.pets where id = ${input.petId}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    await requireFeature(tx, pet.household_id, 'vetBillRescue', VBR_MSG);
    await requireMoney(tx, pet.household_id, input.petId, 'manage_expenses');
    const id = crypto.randomUUID();
    const fromDoc = input.fromReadyDocumentId ?? null;
    let items: ItemInput[] = input.items;
    let extra: Record<string, unknown> = {};
    if (fromDoc) {
      const [d] = await tx<
        {
          pet_id: string;
          document_type: string | null;
          document_date: Date | null;
          title: string;
        }[]
      >`
        select pet_id, document_type::text, document_date, title from public.pet_documents where id = ${fromDoc}`;
      if (!d || d.pet_id !== input.petId)
        throw new AppError('NOT_FOUND', 'We couldn’t find that document for this pet.');
      const lines = await confirmedLines(tx, fromDoc);
      if (!input.items.length)
        items = lines.map((l) => ({
          description: l.description,
          category: l.discount ? 'discount' : classifyCharge(l.description),
          quantity: l.quantity,
          unitPriceCents: l.unitPriceCents,
          amountCents: l.amountCents,
        }));
      const [tot] = await tx<{ data: Record<string, { normalized?: unknown; value?: unknown }> }[]>`
        select data from public.confirmed_items where document_id = ${fromDoc} and kind = 'invoice_totals' and status <> 'dismissed' order by created_at desc limit 1`;
      const [facts] = await tx<
        { data: Record<string, { normalized?: unknown; value?: unknown }> }[]
      >`
        select data from public.confirmed_items where document_id = ${fromDoc} and kind = 'document_facts' order by created_at desc limit 1`;
      const g = (
        o: Record<string, { normalized?: unknown; value?: unknown }> | undefined,
        k: string,
      ) => o?.[k]?.normalized ?? o?.[k]?.value ?? null;
      extra = {
        _docType: d.document_type,
        document_id: fromDoc,
        provenance: 'document_confirmed',
        clinic_name:
          input.clinicName ??
          (g(facts?.data, 'clinic_name') as string | null) ??
          (g(facts?.data, 'provider_name') as string | null),
        document_date: input.documentDate ?? dateStr(d.document_date),
        subtotal_cents: input.subtotalCents ?? dollarsToCents(g(tot?.data, 'subtotal')),
        tax_cents: input.taxCents ?? dollarsToCents(g(tot?.data, 'tax')),
        discount_cents: input.discountCents ?? dollarsToCents(g(tot?.data, 'discount')),
        total_cents: input.totalCents ?? dollarsToCents(g(tot?.data, 'total')),
        payment_terms: input.paymentTerms ?? textOf(g(tot?.data, 'payment_terms'), 1000),
        exclusions: input.exclusions ?? textOf(g(tot?.data, 'exclusions'), 2000),
      };
    }
    await tx`insert into public.vet_estimates ${tx({
      id,
      household_id: pet.household_id,
      pet_id: input.petId,
      ...estCols(input),
      ...withoutDocType(extra),
      confirmed: true,
      confirmed_by: ctx.userId,
      confirmed_at: now(),
    })}`;
    await writeItems(
      tx,
      pet.household_id,
      id,
      items,
      fromDoc && !input.items.length ? 'document_confirmed' : 'owner_entered',
    );
    // An estimate is used up here. An invoice stays offered in the Pet Wallet's "Ready to add",
    // because explaining a bill isn't the same as recording that you paid it.
    if (fromDoc && extraDocType(extra) !== 'vet_invoice')
      await tx`update public.confirmed_items set status = 'applied', applied_table = 'vet_estimates', applied_id = ${id}
                where document_id = ${fromDoc} and status = 'awaiting_feature' and kind in ('invoice_totals', 'line_item')`;
    return oneEstimate(tx, id);
  });
}

export async function updateEstimate(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof estimateUpdateSchema>,
): Promise<EstimateDto> {
  return withUser(ctx, async (tx) => {
    const cur = await oneEstimate(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this estimate.');
    const cols = estCols(input);
    if (Object.keys(cols).length)
      await tx`update public.vet_estimates set ${tx(cols)} where id = ${id}`;
    if (input.items) {
      const [e] = await tx<
        { household_id: string }[]
      >`select household_id from public.vet_estimates where id = ${id}`;
      await writeItems(tx, e!.household_id, id, input.items);
    }
    return oneEstimate(tx, id);
  });
}

export async function deleteEstimate(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const cur = await oneEstimate(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to delete this estimate.');
    await tx`delete from public.vet_estimates where id = ${id}`;
    await tx`update public.estimate_comparisons set estimate_ids = array_remove(estimate_ids, ${id}::uuid) where ${id}::uuid = any(estimate_ids) and cardinality(estimate_ids) > 2`;
    await tx`delete from public.estimate_comparisons where ${id}::uuid = any(estimate_ids)`;
    await tx`update public.confirmed_items set status = 'awaiting_feature', applied_table = null, applied_id = null
              where applied_table = 'vet_estimates' and applied_id = ${id}`;
  });
}

// ── Explanation (M24-B) ─────────────────────────────────────────────────────
type AnalysisRow = {
  id: string;
  estimate_id: string;
  method: 'glossary' | 'ai';
  item_explanations: ItemExplanation[];
  possible_duplicates: BillAnalysisDto['possibleDuplicates'];
  estimate_vs_invoice_diff: BillAnalysisDto['diff'];
  safety_flags: { replaced?: number; urgent?: boolean };
  created_at: Date;
};
async function analysisDto(tx: Tx, a: AnalysisRow): Promise<BillAnalysisDto> {
  const est = await oneEstimate(tx, a.estimate_id);
  return {
    id: a.id,
    estimateId: a.estimate_id,
    method: a.method,
    explanations: a.item_explanations,
    possibleDuplicates: a.possible_duplicates,
    totalsCheck: est.totalsCheck,
    diff: a.estimate_vs_invoice_diff,
    safety: { replaced: a.safety_flags.replaced ?? 0, urgent: Boolean(a.safety_flags.urgent) },
    notice:
      a.method === 'ai' ? BILL_COPY.explanationSource.ai : BILL_COPY.explanationSource.glossary,
    createdAt: iso(a.created_at)!,
  };
}

export async function latestAnalysis(
  ctx: AuthContext,
  estimateId: string,
): Promise<BillAnalysisDto | null> {
  return withUser(ctx, async (tx) => {
    await oneEstimate(tx, estimateId);
    const [a] = await tx<
      AnalysisRow[]
    >`select * from public.vet_bill_analyses where estimate_id = ${estimateId} order by created_at desc limit 1`;
    return a ? analysisDto(tx, a) : null;
  });
}

const AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['line', 'explanation', 'confident'],
        properties: {
          line: { type: 'integer' },
          explanation: { type: 'string' },
          confident: { type: 'boolean' },
        },
      },
    },
  },
};
const AI_INSTRUCTIONS = `You explain wording on US veterinary estimates and invoices for pet owners, in plain English.
For each numbered line, say in ONE short sentence what the wording commonly refers to, starting with "This appears to be".
Rules: Never say whether a charge is necessary, fair, too high, optional, or a mistake. Never mention fraud or overcharging.
Never diagnose, never comment on the pet's health, and never suggest delaying or skipping care.
Never say anything about insurance coverage or financial help. If the wording is ambiguous or you don't recognise it,
set confident to false and give your best neutral reading, or say "This wording isn't clear — ask the clinic what it covers."`;

export async function analyzeEstimate(
  ctx: AuthContext,
  estimateId: string,
  opts: { useAi?: boolean } = {},
): Promise<BillAnalysisDto> {
  const setup = await withUser(ctx, async (tx) => {
    const est = await oneEstimate(tx, estimateId);
    const [e] = await tx<
      { household_id: string }[]
    >`select household_id from public.vet_estimates where id = ${estimateId}`;
    await requireFeature(tx, e!.household_id, 'vetBillRescue', VBR_MSG);
    const [me] = await tx<{ consent: boolean }[]>`
      select privacy_prefs->>'ai_processing_consent_at' is not null as consent from public.profiles where id = ${ctx.userId}`;
    const related = est.relatedEstimateId
      ? await oneEstimate(tx, est.relatedEstimateId).catch(() => null)
      : null;
    return { est, householdId: e!.household_id, consent: Boolean(me?.consent), related };
  });
  const { est } = setup;
  const items = toBillItems(est.items);
  let explanations = explainItems(items);
  let method: 'glossary' | 'ai' = 'glossary';
  let replaced = 0;

  const unknown = explanations.filter((x) => x.source === 'none');
  const provider = aiProvider();
  if (opts.useAi && unknown.length && provider) {
    if (!setup.consent)
      throw new AppError(
        'FORBIDDEN',
        'Turn on AI processing in Settings → Privacy to have AI explain unfamiliar lines.',
        {
          details: { reason: 'ai_consent' },
        },
      );
    await assertWithinBudget();
    await consumeQuota(setup.householdId, 'ai_messages');
    const started = Date.now();
    try {
      const res = await provider.structured<{
        items: { line: number; explanation: string; confident: boolean }[];
      }>({
        model: env.aiModelAssistant,
        instructions: AI_INSTRUCTIONS,
        content: [
          {
            type: 'input_text',
            text: unknown
              .slice(0, 40)
              .map((x) => `${x.lineNo}. ${x.description.slice(0, 200)}`)
              .join('\n'),
          },
        ],
        schemaName: 'bill_explanations',
        schema: AI_SCHEMA,
        maxOutputTokens: 1500,
      });
      await logAiUsage({
        householdId: setup.householdId,
        userId: ctx.userId,
        feature: 'bill_explain',
        model: res.model,
        usage: res.usage,
        latencyMs: Date.now() - started,
        status: 'ok',
      });
      const byLine = new Map(res.data.items.map((i) => [i.line, i]));
      explanations = explanations.map((x) => {
        if (x.source !== 'none') return x;
        const ai = byLine.get(x.lineNo);
        if (!ai) return x;
        const text = ai.explanation.trim().slice(0, 300);
        if (!checkBillSafety(text).ok || !/^this (appears|wording)/i.test(text)) {
          replaced++;
          return x;
        }
        method = 'ai';
        return {
          ...x,
          plainEnglish: text,
          source: 'ai',
          unclear: !ai.confident || x.unclearReasons.length > 1,
          unclearReasons: ai.confident
            ? x.unclearReasons.filter((r) => !r.startsWith('PawPilot doesn’t recognize'))
            : x.unclearReasons,
        };
      });
    } catch (e) {
      await refundQuota(setup.householdId, 'ai_messages').catch(() => {});
      await logAiUsage({
        householdId: setup.householdId,
        userId: ctx.userId,
        feature: 'bill_explain',
        model: env.aiModelAssistant,
        latencyMs: Date.now() - started,
        status: 'error',
      }).catch(() => {});
      if (e instanceof AppError) throw e;
      throw new AppError(
        'UPSTREAM_UNAVAILABLE',
        'The AI explanation isn’t available right now. The glossary explanations are still shown.',
      );
    }
  }
  const dupes = findPossibleDuplicates(items);
  const diff =
    setup.related && est.docKind !== 'estimate'
      ? diffEstimateInvoice(
          {
            totalCents: setup.related.totalCents,
            totalLowCents: setup.related.totalLowCents,
            totalHighCents: setup.related.totalHighCents,
            items: toBillItems(setup.related.items),
          },
          { totalCents: est.totalCents, items },
        )
      : null;
  const id = crypto.randomUUID();
  await withService(
    (tx) =>
      tx`insert into public.vet_bill_analyses ${tx({
        id,
        household_id: setup.householdId,
        estimate_id: estimateId,
        method,
        model: method === 'ai' ? env.aiModelAssistant : null,
        prompt_version: method === 'ai' ? BILL_PROMPT_VERSION : 'glossary-v1',
        item_explanations: tx.json(explanations as never),
        unclear_items: tx.json(explanations.filter((x) => x.unclear).map((x) => x.lineNo) as never),
        possible_duplicates: tx.json(dupes as never),
        estimate_vs_invoice_diff: diff ? tx.json(diff as never) : null,
        safety_flags: tx.json({ replaced, urgent: est.urgent } as never),
        created_by: ctx.userId,
      })}`,
  );
  return withUser(ctx, async (tx) => {
    const [a] = await tx<AnalysisRow[]>`select * from public.vet_bill_analyses where id = ${id}`;
    return analysisDto(tx, a!);
  });
}

// ── Comparisons (M24-C) ────────────────────────────────────────────────────
const comparable = (e: EstimateDto): ComparableEstimate => ({
  id: e.id,
  label: e.label,
  documentDate: e.documentDate,
  exclusions: e.exclusions,
  paymentTerms: e.paymentTerms,
  totalCents: e.totalCents,
  totalLowCents: e.totalLowCents,
  totalHighCents: e.totalHighCents,
  items: toBillItems(e.items),
});

type CmpRow = {
  id: string;
  pet_id: string;
  pet_name: string;
  title: string;
  estimate_ids: string[];
  notes: string | null;
  can_edit: boolean;
  updated_at: Date;
};
async function comparisonDto(tx: Tx, r: CmpRow): Promise<ComparisonDto> {
  const rows = await tx<EstRow[]>`select ${EST_SELECT(tx)} where e.id = any(${r.estimate_ids})`;
  const ests = await estimateDtos(tx, rows);
  const ordered = r.estimate_ids
    .map((id) => ests.find((e) => e.id === id))
    .filter((e): e is EstimateDto => Boolean(e));
  return {
    id: r.id,
    petId: r.pet_id,
    petName: r.pet_name,
    title: r.title,
    estimateIds: ordered.map((e) => e.id),
    notes: r.notes,
    result: compareEstimates(ordered.map(comparable)),
    canEdit: r.can_edit,
    updatedAt: iso(r.updated_at)!,
  };
}
const CMP_SELECT = (tx: Tx) => tx`
  c.id, c.pet_id, p.name as pet_name, c.title, c.estimate_ids, c.notes, public.pp_has_pet_perm(c.pet_id, 'manage_expenses') as can_edit, c.updated_at
  from public.estimate_comparisons c join public.pets p on p.id = c.pet_id`;

export async function listComparisons(ctx: AuthContext, householdId?: string) {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await tx<
      CmpRow[]
    >`select ${CMP_SELECT(tx)} where c.household_id = ${h.id} order by c.updated_at desc`;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      petName: r.pet_name,
      count: r.estimate_ids.length,
      updatedAt: iso(r.updated_at)!,
    }));
  });
}
export async function getComparison(ctx: AuthContext, id: string): Promise<ComparisonDto> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<CmpRow[]>`select ${CMP_SELECT(tx)} where c.id = ${id}`;
    if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that comparison.');
    return comparisonDto(tx, r);
  });
}
export async function createComparison(
  ctx: AuthContext,
  input: z.output<typeof comparisonCreateSchema>,
): Promise<ComparisonDto> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { household_id: string }[]
    >`select household_id from public.pets where id = ${input.petId}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    await requireFeature(tx, pet.household_id, 'vetBillRescue', VBR_MSG);
    await requireMoney(tx, pet.household_id, input.petId, 'manage_expenses');
    const [r] = await tx<{ id: string }[]>`
      insert into public.estimate_comparisons (household_id, pet_id, title, estimate_ids, notes)
      values (${pet.household_id}, ${input.petId}, ${input.title}, ${input.estimateIds}, ${input.notes ?? null}) returning id`;
    const [row] = await tx<CmpRow[]>`select ${CMP_SELECT(tx)} where c.id = ${r!.id}`;
    return comparisonDto(tx, row!);
  });
}
export async function updateComparison(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof comparisonUpdateSchema>,
): Promise<ComparisonDto> {
  return withUser(ctx, async (tx) => {
    const cols: Record<string, unknown> = {};
    if (input.title !== undefined) cols.title = input.title;
    if (input.estimateIds !== undefined) cols.estimate_ids = input.estimateIds;
    if (input.notes !== undefined) cols.notes = input.notes;
    const r = Object.keys(cols).length
      ? await tx`update public.estimate_comparisons set ${tx(cols)} where id = ${id} returning id`
      : [{ id }];
    if (!r.length) throw new AppError('NOT_FOUND', 'We couldn’t find that comparison.');
    const [row] = await tx<CmpRow[]>`select ${CMP_SELECT(tx)} where c.id = ${id}`;
    if (!row) throw new AppError('NOT_FOUND');
    return comparisonDto(tx, row);
  });
}
export async function deleteComparison(ctx: AuthContext, id: string) {
  await withUser(ctx, async (tx) => {
    const r = await tx`delete from public.estimate_comparisons where id = ${id} returning id`;
    if (!r.length) throw new AppError('NOT_FOUND');
  });
}

// ── Questions (M24-D) ──────────────────────────────────────────────────────
type QRow = {
  id: string;
  pet_id: string;
  context_type: QuestionListDto['contextType'];
  context_id: string | null;
  title: string;
  questions: VetQuestion[];
  can_edit: boolean;
  updated_at: Date;
};
const qDto = (r: QRow): QuestionListDto => ({
  id: r.id,
  petId: r.pet_id,
  contextType: r.context_type,
  contextId: r.context_id,
  title: r.title,
  questions: r.questions,
  canEdit: r.can_edit,
  updatedAt: iso(r.updated_at)!,
});
const Q_SELECT = (tx: Tx) =>
  tx`q.*, public.pp_has_pet_perm(q.pet_id, 'manage_expenses') as can_edit from public.vet_question_lists q`;

async function suggestFor(
  tx: Tx,
  ctx: AuthContext,
  type: 'estimate' | 'comparison',
  id: string,
): Promise<{ petId: string; householdId: string; title: string; questions: VetQuestion[] }> {
  if (type === 'estimate') {
    const est = await oneEstimate(tx, id);
    const [e] = await tx<
      { household_id: string }[]
    >`select household_id from public.vet_estimates where id = ${id}`;
    const items = toBillItems(est.items);
    const related = est.relatedEstimateId
      ? await oneEstimate(tx, est.relatedEstimateId).catch(() => null)
      : null;
    return {
      petId: est.petId,
      householdId: e!.household_id,
      title: `Questions about ${est.label}`,
      questions: generateQuestions({
        items,
        hasTotal: est.totalCents != null,
        hasRange: est.totalLowCents != null || est.items.some((i) => i.amountLowCents != null),
        docKind: est.docKind,
        explanations: explainItems(items),
        duplicates: findPossibleDuplicates(items),
        diff:
          related && est.docKind !== 'estimate'
            ? diffEstimateInvoice(
                { totalCents: related.totalCents, items: toBillItems(related.items) },
                { totalCents: est.totalCents, items },
              )
            : null,
      }),
    };
  }
  const cmp = await getComparisonTx(tx, id);
  const all = (await Promise.all(cmp.estimateIds.map((eid) => oneEstimate(tx, eid)))).flatMap((e) =>
    toBillItems(e.items),
  );
  const [c] = await tx<
    { household_id: string }[]
  >`select household_id from public.estimate_comparisons where id = ${id}`;
  void ctx;
  return {
    petId: cmp.petId,
    householdId: c!.household_id,
    title: `Questions about ${cmp.title}`,
    questions: generateQuestions({
      items: all,
      hasTotal: true,
      hasRange: cmp.result.totals.some((t) => t.lowCents != null),
      docKind: 'estimate',
      explanations: explainItems(all),
      comparisonGaps: cmp.result.missingDetails.flat(),
    }),
  };
}
async function getComparisonTx(tx: Tx, id: string) {
  const [r] = await tx<CmpRow[]>`select ${CMP_SELECT(tx)} where c.id = ${id}`;
  if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that comparison.');
  return comparisonDto(tx, r);
}

/** The question list for an estimate or comparison — created with suggestions the first time. */
export async function questionsFor(
  ctx: AuthContext,
  type: 'estimate' | 'comparison',
  id: string,
): Promise<QuestionListDto> {
  return withUser(ctx, async (tx) => {
    const [existing] = await tx<
      QRow[]
    >`select ${Q_SELECT(tx)} where q.context_type = ${type} and q.context_id = ${id}`;
    if (existing) return qDto(existing);
    const s = await suggestFor(tx, ctx, type, id);
    const [r] = await tx<{ id: string }[]>`
      insert into public.vet_question_lists (household_id, pet_id, context_type, context_id, title, questions)
      values (${s.householdId}, ${s.petId}, ${type}, ${id}, ${s.title.slice(0, 120)}, ${tx.json(s.questions as never)}) returning id`;
    const [row] = await tx<QRow[]>`select ${Q_SELECT(tx)} where q.id = ${r!.id}`;
    return qDto(row!);
  });
}

export async function saveQuestions(
  ctx: AuthContext,
  listId: string,
  questions: VetQuestion[],
): Promise<QuestionListDto> {
  // Owners can write their own questions however they like; PawPilot's suggestions are the ones
  // held to the safety check (in generateQuestions).
  return withUser(ctx, async (tx) => {
    const r =
      await tx`update public.vet_question_lists set questions = ${tx.json(questions as never)} where id = ${listId} returning id`;
    if (!r.length) throw new AppError('NOT_FOUND');
    const [row] = await tx<QRow[]>`select ${Q_SELECT(tx)} where q.id = ${listId}`;
    return qDto(row!);
  });
}

/** Re-suggest after the estimate changed: keeps your own questions and anything you answered. */
export async function refreshQuestions(ctx: AuthContext, listId: string): Promise<QuestionListDto> {
  return withUser(ctx, async (tx) => {
    const [cur] = await tx<QRow[]>`select ${Q_SELECT(tx)} where q.id = ${listId}`;
    if (!cur || !cur.context_id || cur.context_type === 'general') throw new AppError('NOT_FOUND');
    const s = await suggestFor(tx, ctx, cur.context_type, cur.context_id);
    const keep = cur.questions.filter((q) => q.source === 'owner' || q.answered || q.answerNote);
    const merged = [
      ...keep,
      ...s.questions.filter((q) => !keep.some((k) => k.text === q.text)),
    ].map((q, i) =>
      q.source === 'owner' || q.answered ? q : { ...q, id: `q${Date.now().toString(36)}${i}` },
    );
    await tx`update public.vet_question_lists set questions = ${tx.json(merged as never)} where id = ${listId}`;
    const [row] = await tx<QRow[]>`select ${Q_SELECT(tx)} where q.id = ${listId}`;
    return qDto(row!);
  });
}

export async function listQuestionLists(ctx: AuthContext, householdId?: string) {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await tx<(QRow & { pet_name: string })[]>`
      select q.*, p.name as pet_name, true as can_edit from public.vet_question_lists q join public.pets p on p.id = q.pet_id
       where q.household_id = ${h.id} order by q.updated_at desc`;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      petName: r.pet_name,
      count: r.questions.length,
      updatedAt: iso(r.updated_at)!,
    }));
  });
}
export async function getQuestionList(ctx: AuthContext, id: string): Promise<QuestionListDto> {
  return withUser(ctx, async (tx) => {
    const [row] = await tx<QRow[]>`select ${Q_SELECT(tx)} where q.id = ${id}`;
    if (!row) throw new AppError('NOT_FOUND');
    return qDto(row);
  });
}

// ── Out-of-pocket (M24-G) ──────────────────────────────────────────────────
type CaseRow = {
  id: string;
  pet_id: string;
  pet_name: string;
  title: string;
  estimate_id: string | null;
  final_invoice_id: string | null;
  insurance_claim_id: string | null;
  assistance_application_id: string | null;
  estimated_cents: string | null;
  billed_cents: string | null;
  insurance_reimbursed_cents: string | null;
  assistance_received_cents: string | null;
  paid_cents: string | null;
  notes: string | null;
  can_edit: boolean;
  updated_at: Date;
  est_total: string | null;
  est_high: string | null;
  inv_total: string | null;
  claim_reimbursed: string | null;
  app_received: string | null;
};
const CASE_SELECT = (tx: Tx) => tx`
  c.*, p.name as pet_name, public.pp_has_pet_perm(c.pet_id, 'manage_expenses') as can_edit,
  e.total_cents as est_total, e.total_high_cents as est_high, i.total_cents as inv_total,
  cl.reimbursed_amount_cents as claim_reimbursed, a.amount_received_cents as app_received
  from public.vet_cost_cases c join public.pets p on p.id = c.pet_id
  left join public.vet_estimates e on e.id = c.estimate_id
  left join public.vet_estimates i on i.id = c.final_invoice_id
  left join public.insurance_claims cl on cl.id = c.insurance_claim_id
  left join public.assistance_applications a on a.id = c.assistance_application_id`;

function caseDto(r: CaseRow): CostCaseDto {
  const fig = (
    manual: string | null,
    linked: string | null,
    source: Figure['source'],
    basis: Figure['basis'],
  ): Figure =>
    manual != null
      ? { cents: Number(manual), source: 'you_entered', basis }
      : linked != null
        ? { cents: Number(linked), source, basis }
        : { cents: null, source: 'none', basis };
  const out = computeOutOfPocket({
    estimated: fig(r.estimated_cents, r.est_total ?? r.est_high, 'linked_estimate', 'estimate'),
    billed: fig(r.billed_cents, r.inv_total, 'linked_invoice', 'confirmed'),
    insuranceReimbursed: fig(
      r.insurance_reimbursed_cents,
      r.claim_reimbursed,
      'linked_claim',
      'confirmed',
    ),
    assistanceReceived: fig(
      r.assistance_received_cents,
      r.app_received,
      'linked_application',
      'confirmed',
    ),
    paid: fig(r.paid_cents, null, 'none', 'confirmed'),
  });
  return {
    id: r.id,
    petId: r.pet_id,
    petName: r.pet_name,
    title: r.title,
    estimateId: r.estimate_id,
    finalInvoiceId: r.final_invoice_id,
    insuranceClaimId: r.insurance_claim_id,
    assistanceApplicationId: r.assistance_application_id,
    manual: {
      estimatedCents: num(r.estimated_cents),
      billedCents: num(r.billed_cents),
      insuranceReimbursedCents: num(r.insurance_reimbursed_cents),
      assistanceReceivedCents: num(r.assistance_received_cents),
      paidCents: num(r.paid_cents),
    },
    notes: r.notes,
    outOfPocket: out,
    canEdit: r.can_edit,
    updatedAt: iso(r.updated_at)!,
  };
}
const caseCols = (i: Partial<z.output<typeof costCaseSchema>>) => {
  const map: [keyof z.output<typeof costCaseSchema>, string][] = [
    ['title', 'title'],
    ['estimateId', 'estimate_id'],
    ['finalInvoiceId', 'final_invoice_id'],
    ['insuranceClaimId', 'insurance_claim_id'],
    ['assistanceApplicationId', 'assistance_application_id'],
    ['estimatedCents', 'estimated_cents'],
    ['billedCents', 'billed_cents'],
    ['insuranceReimbursedCents', 'insurance_reimbursed_cents'],
    ['assistanceReceivedCents', 'assistance_received_cents'],
    ['paidCents', 'paid_cents'],
    ['notes', 'notes'],
  ];
  const cols: Record<string, unknown> = {};
  for (const [k, c] of map) if (i[k] !== undefined) cols[c] = i[k] ?? null;
  return cols;
};
async function checkCaseLinks(tx: Tx, petId: string, i: Partial<z.output<typeof costCaseSchema>>) {
  const checks: [string | null | undefined, string][] = [
    [i.estimateId, 'vet_estimates'],
    [i.finalInvoiceId, 'vet_estimates'],
    [i.insuranceClaimId, 'insurance_claims'],
  ];
  for (const [id, table] of checks)
    if (id) {
      const r =
        await tx`select 1 from ${tx(`public.${table}`)} where id = ${id} and pet_id = ${petId}`;
      if (!r.length) throw new AppError('VALIDATION_FAILED', 'Link documents for the same pet.');
    }
  if (i.assistanceApplicationId) {
    const r =
      await tx`select 1 from public.assistance_applications where id = ${i.assistanceApplicationId} and (pet_id is null or pet_id = ${petId})`;
    if (!r.length) throw new AppError('VALIDATION_FAILED', 'Link an application for the same pet.');
  }
}

export async function listCases(ctx: AuthContext, householdId?: string): Promise<CostCaseDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await tx<
      CaseRow[]
    >`select ${CASE_SELECT(tx)} where c.household_id = ${h.id} order by c.updated_at desc`;
    return rows.map(caseDto);
  });
}
export async function getCase(ctx: AuthContext, id: string): Promise<CostCaseDto> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<CaseRow[]>`select ${CASE_SELECT(tx)} where c.id = ${id}`;
    if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that cost plan.');
    return caseDto(r);
  });
}
export async function createCase(
  ctx: AuthContext,
  input: z.output<typeof costCaseSchema>,
): Promise<CostCaseDto> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { household_id: string }[]
    >`select household_id from public.pets where id = ${input.petId}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    await requireFeature(tx, pet.household_id, 'vetBillRescue', VBR_MSG);
    await requireMoney(tx, pet.household_id, input.petId, 'manage_expenses');
    await checkCaseLinks(tx, input.petId, input);
    const [r] = await tx<
      { id: string }[]
    >`insert into public.vet_cost_cases ${tx({ household_id: pet.household_id, pet_id: input.petId, ...caseCols(input) })} returning id`;
    const [row] = await tx<CaseRow[]>`select ${CASE_SELECT(tx)} where c.id = ${r!.id}`;
    return caseDto(row!);
  });
}
export async function updateCase(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof costCaseUpdateSchema>,
): Promise<CostCaseDto> {
  return withUser(ctx, async (tx) => {
    const [cur] = await tx<CaseRow[]>`select ${CASE_SELECT(tx)} where c.id = ${id}`;
    if (!cur) throw new AppError('NOT_FOUND');
    if (!cur.can_edit) throw new AppError('FORBIDDEN', 'You don’t have permission to change this.');
    await checkCaseLinks(tx, cur.pet_id, input);
    const cols = caseCols(input);
    if (Object.keys(cols).length)
      await tx`update public.vet_cost_cases set ${tx(cols)} where id = ${id}`;
    const [row] = await tx<CaseRow[]>`select ${CASE_SELECT(tx)} where c.id = ${id}`;
    return caseDto(row!);
  });
}
export async function deleteCase(ctx: AuthContext, id: string) {
  await withUser(ctx, async (tx) => {
    const r = await tx`delete from public.vet_cost_cases where id = ${id} returning id`;
    if (!r.length) throw new AppError('NOT_FOUND');
  });
}

// ── Home (M24-H) ───────────────────────────────────────────────────────────
/** A confirmed text value, trimmed to the column's limit (null when empty or not text). */
const textOf = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

const extraDocType = (e: Record<string, unknown>) => e._docType as string | null | undefined;
function withoutDocType(e: Record<string, unknown>) {
  const { _docType, ...rest } = e;
  void _docType;
  return rest;
}

/** Confirmed estimates and bills (with line items) that haven't been opened in Vet Bill Rescue yet. */
async function billDocumentRows(tx: Tx, householdId: string) {
  return tx<
    {
      id: string;
      title: string;
      document_type: string;
      document_date: Date | null;
      pet_id: string;
      pet_name: string;
      lines: number;
    }[]
  >`
    select d.id, d.title, d.document_type::text, d.document_date, d.pet_id, p.name as pet_name,
           (select count(*)::int from public.confirmed_items li where li.document_id = d.id and li.kind = 'line_item' and li.status <> 'dismissed') as lines
      from public.pet_documents d join public.pets p on p.id = d.pet_id
     where d.household_id = ${householdId} and d.archived_at is null
       and d.document_type in ('vet_estimate', 'vet_invoice', 'treatment_plan')
       and exists (select 1 from public.confirmed_items ci where ci.document_id = d.id
                    and ci.kind in ('invoice_totals', 'line_item') and ci.status <> 'dismissed')
       and not exists (select 1 from public.vet_estimates ve where ve.document_id = d.id)
       and public.pp_has_pet_perm(d.pet_id, 'manage_expenses')
     order by d.document_date desc nulls last, d.created_at desc limit 50`;
}

export interface BillDocumentCandidate {
  documentId: string;
  title: string;
  documentType: string;
  docKind: 'estimate' | 'final_invoice';
  documentDate: string | null;
  petId: string;
  petName: string;
  lineCount: number;
}
export async function billDocumentCandidates(
  ctx: AuthContext,
  householdId?: string,
): Promise<BillDocumentCandidate[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await billDocumentRows(tx, h.id);
    return rows.map((r) => ({
      documentId: r.id,
      title: r.title,
      documentType: r.document_type,
      docKind: r.document_type === 'vet_invoice' ? 'final_invoice' : 'estimate',
      documentDate: dateStr(r.document_date),
      petId: r.pet_id,
      petName: r.pet_name,
      lineCount: r.lines,
    }));
  });
}

export async function billRescueOverview(
  ctx: AuthContext,
  householdId?: string,
): Promise<BillRescueOverviewDto> {
  const flags = await withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const [vbr, af] = await Promise.all([
      planFeature(tx, h.id, 'vetBillRescue'),
      planFeature(tx, h.id, 'assistanceFinder'),
    ]);
    const history = await tx<{ month: string; cents: string }[]>`
      select to_char(e.spent_on, 'YYYY-MM') as month, sum(e.amount_cents) as cents from public.expenses e
        join public.expense_categories c on c.id = e.category_id
       where e.household_id = ${h.id} and e.kind = 'actual' and e.currency = 'USD'
         and c.slug in ('vet_visits', 'emergency_care', 'medication', 'preventive_care')
         and e.spent_on >= (date_trunc('month', ${now()}::timestamptz) - interval '11 months')::date
       group by 1 order by 1`;
    const ready = await billDocumentRows(tx, h.id);
    return { id: h.id, vbr, af, history, ready: ready.length };
  });
  const [estimates, comparisons, questionLists, applications, cases] = await Promise.all([
    listEstimates(ctx, { householdId: flags.id }),
    listComparisons(ctx, flags.id),
    listQuestionLists(ctx, flags.id),
    listApplications(ctx, flags.id),
    listCases(ctx, flags.id),
  ]);
  return {
    estimates,
    comparisons,
    questionLists,
    applications,
    cases,
    vetCostHistory: flags.history.map((h) => ({ month: h.month, actualCents: Number(h.cents) })),
    ready: flags.ready,
    planAllows: { vetBillRescue: flags.vbr, assistanceFinder: flags.af },
  };
}

// ── Printable summary (explanation + questions) ─────────────────────────────
export async function billSummaryPdf(
  ctx: AuthContext,
  estimateId: string,
): Promise<{ bytes: Uint8Array; filename: string }> {
  const est = await getEstimate(ctx, estimateId);
  const analysis =
    (await latestAnalysis(ctx, estimateId)) ?? (await analyzeEstimate(ctx, estimateId));
  const qs = await questionsFor(ctx, 'estimate', estimateId);
  const pdf = await TextPdf.create(`${est.label} - explained`);
  pdf.text(est.label, { size: 18, bold: true });
  pdf.text(
    `${est.petName}${est.documentDate ? ` - ${est.documentDate}` : ''} - prepared with PawPilot`,
    { muted: true, gap: 4 },
  );
  pdf.text(BILL_COPY.disclaimer, { size: 9, muted: true, gap: 4 });
  if (est.urgent) pdf.text(BILL_COPY.urgent, { bold: true, gap: 4 });
  const total =
    est.totalLowCents != null || est.totalHighCents != null
      ? `${formatMoney(est.totalLowCents)} to ${formatMoney(est.totalHighCents)}`
      : formatMoney(est.totalCents);
  pdf.text(`Total shown: ${total}`, { bold: true });
  if (est.totalsCheck.note) pdf.text(est.totalsCheck.note);
  pdf.heading('What each line appears to be');
  pdf.table(
    ['Line', 'Kind', 'Plain English', 'Amount'],
    est.items.map((it) => {
      const x = analysis.explanations.find((e) => e.lineNo === it.lineNo);
      const amt =
        it.amountLowCents != null || it.amountHighCents != null
          ? `${formatMoney(it.amountLowCents)}-${formatMoney(it.amountHighCents)}`
          : formatMoney(it.amountCents);
      return [
        it.description,
        ITEM_CATEGORY_LABEL[it.category],
        (x?.plainEnglish ?? 'Not recognized — ask the clinic.') +
          (x?.unclear && x.plainEnglish ? ' (worth asking about)' : ''),
        amt,
      ];
    }),
    [0.24, 0.16, 0.44, 0.16],
  );
  pdf.text(analysis.notice, { size: 9, muted: true });
  if (analysis.possibleDuplicates.length) {
    pdf.heading('Lines that look alike');
    for (const d of analysis.possibleDuplicates)
      pdf.text(`Lines ${d.lineNos.join(' and ')}: ${d.note}`);
  }
  if (analysis.diff) {
    pdf.heading('Compared with the estimate');
    pdf.text(analysis.diff.summary);
  }
  pdf.heading('Questions to ask');
  qs.questions.forEach((q, i) =>
    pdf.text(`${i + 1}. ${q.text}${q.answerNote ? `\n   Answer: ${q.answerNote}` : ''}`, {
      gap: 2,
    }),
  );
  pdf.footer('PawPilot - for discussion with your veterinary clinic');
  const safe =
    est.label
      .replace(/[^\w .()-]+/g, '')
      .trim()
      .slice(0, 60) || 'estimate';
  return { bytes: await pdf.save(), filename: `${safe} - explained.pdf` };
}
