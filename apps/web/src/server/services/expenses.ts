import 'server-only';
import {
  AppError,
  EXPENSE_KIND_LABEL,
  addDays,
  addMonths,
  csvCell,
  formatMoney,
  latestAllowedDate,
  monthKey,
  monthsBetween,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type ExpenseQuery,
  type MoneyReadyItemDto,
  type WalletSummaryDto,
  type WalletTotalsRow,
  type categoryCreateSchema,
  type expenseCreateSchema,
  type expenseUpdateSchema,
  type walletSummaryQuerySchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser, type Tx } from '../db';
import { dateStr, dollarsToCents, iso, moneyHousehold, requireMoney } from './money-common';
import { TextPdf } from './text-pdf';

type CreateInput = z.output<typeof expenseCreateSchema>;
type UpdateInput = z.output<typeof expenseUpdateSchema>;
type SummaryQuery = z.output<typeof walletSummaryQuerySchema>;

// ── Categories ──────────────────────────────────────────────────────────────
type CatRow = {
  id: string;
  name: string;
  slug: string;
  icon: string;
  is_system: boolean;
  archived_at: Date | null;
};
const catDto = (c: CatRow): ExpenseCategoryDto => ({
  id: c.id,
  name: c.name,
  slug: c.slug,
  icon: c.icon,
  isSystem: c.is_system,
  archived: Boolean(c.archived_at),
});

export async function listCategories(
  ctx: AuthContext,
  householdId?: string,
): Promise<ExpenseCategoryDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await tx<CatRow[]>`
      select id, name, slug, icon, is_system, archived_at from public.expense_categories
       where household_id is null or household_id = ${h.id}
       order by is_system desc, sort_order, lower(name)`;
    return rows.map(catDto);
  });
}

export async function createCategory(
  ctx: AuthContext,
  input: z.output<typeof categoryCreateSchema>,
  householdId?: string,
): Promise<ExpenseCategoryDto> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    await requireMoney(tx, h.id, null, 'manage_expenses');
    const base =
      input.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 50) || 'category';
    const existing = await tx<{ slug: string; name: string }[]>`
      select slug, name from public.expense_categories where household_id is null or household_id = ${h.id}`;
    if (existing.some((c) => c.name.toLowerCase() === input.name.toLowerCase()))
      throw new AppError('CONFLICT', 'There’s already a category with that name.');
    let slug = base;
    for (let i = 2; existing.some((c) => c.slug === slug); i++) slug = `${base}_${i}`;
    const [row] = await tx<CatRow[]>`
      insert into public.expense_categories (household_id, name, slug, sort_order)
      values (${h.id}, ${input.name}, ${slug}, 200)
      returning id, name, slug, icon, is_system, archived_at`;
    return catDto(row!);
  });
}

export async function setCategoryArchived(
  ctx: AuthContext,
  id: string,
  archived: boolean,
): Promise<ExpenseCategoryDto> {
  return withUser(ctx, async (tx) => {
    const [row] = await tx<CatRow[]>`
      update public.expense_categories set archived_at = ${archived ? now() : null}
       where id = ${id} and not is_system
       returning id, name, slug, icon, is_system, archived_at`;
    if (!row) throw new AppError('NOT_FOUND', 'Built-in categories can’t be changed.');
    return catDto(row);
  });
}

// ── Expenses ────────────────────────────────────────────────────────────────
type ExpRow = {
  id: string;
  household_id: string;
  pet_id: string | null;
  pet_name: string | null;
  kind: 'actual' | 'estimated';
  amount_cents: string | number;
  currency: string;
  spent_on: Date | string;
  category_id: string;
  category_name: string;
  category_slug: string;
  provider: string | null;
  description: string | null;
  payment_notes: string | null;
  receipt_document_id: string | null;
  receipt_title: string | null;
  vet_estimate_id: string | null;
  provenance: ExpenseDto['provenance'];
  created_by_name: string | null;
  can_edit: boolean;
  created_at: Date;
  updated_at: Date;
};
const SELECT = (tx: Tx) => tx`
  e.id, e.household_id, e.pet_id, p.name as pet_name, e.kind, e.amount_cents, e.currency, e.spent_on,
  e.category_id, c.name as category_name, c.slug as category_slug, e.provider, e.description, e.payment_notes,
  e.receipt_document_id, d.title as receipt_title, e.vet_estimate_id, e.provenance,
  coalesce(nullif(mp.display_name, ''), mp.full_name) as created_by_name,
  public.pp_can_money(e.household_id, e.pet_id, 'manage_expenses') as can_edit, e.created_at, e.updated_at`;
const FROM = (tx: Tx) => tx`
  public.expenses e
  join public.expense_categories c on c.id = e.category_id
  left join public.pets p on p.id = e.pet_id
  left join public.pet_documents d on d.id = e.receipt_document_id
  left join public.member_profiles mp on mp.id = e.created_by`;

const dto = (r: ExpRow): ExpenseDto => ({
  id: r.id,
  householdId: r.household_id,
  petId: r.pet_id,
  petName: r.pet_name,
  kind: r.kind,
  amountCents: Number(r.amount_cents),
  currency: r.currency,
  spentOn: dateStr(r.spent_on)!,
  categoryId: r.category_id,
  categoryName: r.category_name,
  categorySlug: r.category_slug,
  provider: r.provider,
  description: r.description,
  paymentNotes: r.payment_notes,
  receiptDocumentId: r.receipt_document_id,
  receiptTitle: r.receipt_title,
  vetEstimateId: r.vet_estimate_id,
  provenance: r.provenance,
  createdByName: r.created_by_name,
  canEdit: r.can_edit,
  createdAt: iso(r.created_at)!,
  updatedAt: iso(r.updated_at)!,
});

function filters(tx: Tx, householdId: string, q: Partial<ExpenseQuery>) {
  const like = q.q ? `%${q.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;
  return tx`
    e.household_id = ${householdId}
    ${q.petId === 'shared' ? tx`and e.pet_id is null` : q.petId ? tx`and e.pet_id = ${q.petId}` : tx``}
    ${q.categoryId ? tx`and e.category_id = ${q.categoryId}` : tx``}
    ${q.kind ? tx`and e.kind = ${q.kind}` : tx``}
    ${q.from ? tx`and e.spent_on >= ${q.from}` : tx``}
    ${q.to ? tx`and e.spent_on <= ${q.to}` : tx``}
    ${like ? tx`and (e.provider ilike ${like} or e.description ilike ${like} or e.payment_notes ilike ${like} or c.name ilike ${like} or p.name ilike ${like})` : tx``}`;
}
const ORDER = {
  date_desc: 'e.spent_on desc, e.created_at desc',
  date_asc: 'e.spent_on asc, e.created_at asc',
  amount_desc: 'e.amount_cents desc, e.spent_on desc',
  amount_asc: 'e.amount_cents asc, e.spent_on desc',
} as const;

export async function listExpenses(
  ctx: AuthContext,
  q: ExpenseQuery,
): Promise<{ data: ExpenseDto[]; total: number; actualCents: number; estimatedCents: number }> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, q.householdId);
    const rows = await tx<ExpRow[]>`
      select ${SELECT(tx)} from ${FROM(tx)} where ${filters(tx, h.id, q)}
       order by ${tx.unsafe(ORDER[q.sort])} limit ${q.limit} offset ${q.offset}`;
    const [agg] = await tx<{ n: number; actual: string | null; estimated: string | null }[]>`
      select count(*)::int as n,
             sum(e.amount_cents) filter (where e.kind = 'actual' and e.currency = 'USD') as actual,
             sum(e.amount_cents) filter (where e.kind = 'estimated' and e.currency = 'USD') as estimated
        from ${FROM(tx)} where ${filters(tx, h.id, q)}`;
    return {
      data: rows.map(dto),
      total: agg?.n ?? 0,
      actualCents: Number(agg?.actual ?? 0),
      estimatedCents: Number(agg?.estimated ?? 0),
    };
  });
}

async function one(tx: Tx, id: string): Promise<ExpenseDto> {
  const [r] = await tx<ExpRow[]>`select ${SELECT(tx)} from ${FROM(tx)} where e.id = ${id}`;
  if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that expense.');
  return dto(r);
}

export async function getExpense(ctx: AuthContext, id: string): Promise<ExpenseDto> {
  return withUser(ctx, (tx) => one(tx, id));
}

async function checkCategory(tx: Tx, householdId: string, id: string) {
  const [c] = await tx<{ archived_at: Date | null }[]>`
    select archived_at from public.expense_categories where id = ${id} and (household_id is null or household_id = ${householdId})`;
  if (!c)
    throw new AppError('VALIDATION_FAILED', undefined, {
      fields: { categoryId: 'Choose a category.' },
    });
}

export async function createExpense(ctx: AuthContext, input: CreateInput): Promise<ExpenseDto> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, input.householdId);
    await requireMoney(tx, h.id, input.petId, 'manage_expenses');
    await checkCategory(tx, h.id, input.categoryId);
    const fromDoc = input.fromReadyDocumentId ?? null;
    if (fromDoc) {
      const [d] = await tx<
        { pet_id: string }[]
      >`select pet_id from public.pet_documents where id = ${fromDoc} and household_id = ${h.id}`;
      if (!d) throw new AppError('NOT_FOUND', 'We couldn’t find that document.');
    }
    const id = crypto.randomUUID();
    await tx`insert into public.expenses ${tx({
      id,
      household_id: h.id,
      pet_id: input.petId,
      kind: input.kind,
      amount_cents: input.amountCents,
      currency: input.currency,
      spent_on: input.spentOn,
      category_id: input.categoryId,
      provider: input.provider,
      description: input.description,
      payment_notes: input.paymentNotes,
      receipt_document_id: input.receiptDocumentId ?? fromDoc,
      vet_estimate_id: input.vetEstimateId ?? null,
      provenance: fromDoc ? 'document_confirmed' : 'owner_entered',
      source_document_id: fromDoc && input.kind === 'actual' ? fromDoc : null,
    })}`;
    if (fromDoc)
      await tx`update public.confirmed_items set status = 'applied', applied_table = 'expenses', applied_id = ${id}
                where document_id = ${fromDoc} and status = 'awaiting_feature' and kind in ('invoice_totals', 'line_item')`;
    return one(tx, id);
  });
}

export async function updateExpense(
  ctx: AuthContext,
  id: string,
  input: UpdateInput,
): Promise<ExpenseDto> {
  return withUser(ctx, async (tx) => {
    const cur = await one(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this expense.');
    if (input.petId !== undefined && input.petId !== cur.petId)
      await requireMoney(tx, cur.householdId, input.petId, 'manage_expenses');
    if (input.categoryId) await checkCategory(tx, cur.householdId, input.categoryId);
    const kind = input.kind ?? cur.kind;
    const spentOn = input.spentOn ?? cur.spentOn;
    if (kind === 'actual' && spentOn > latestAllowedDate(now()))
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { spentOn: 'A paid expense can’t be in the future. Mark it as estimated instead.' },
      });
    const cols: Record<string, unknown> = {};
    const map: [keyof UpdateInput, string][] = [
      ['petId', 'pet_id'],
      ['kind', 'kind'],
      ['amountCents', 'amount_cents'],
      ['currency', 'currency'],
      ['spentOn', 'spent_on'],
      ['categoryId', 'category_id'],
      ['provider', 'provider'],
      ['description', 'description'],
      ['paymentNotes', 'payment_notes'],
      ['receiptDocumentId', 'receipt_document_id'],
      ['vetEstimateId', 'vet_estimate_id'],
    ];
    for (const [k, c] of map) if (input[k] !== undefined) cols[c] = input[k] ?? null;
    if (Object.keys(cols).length) await tx`update public.expenses set ${tx(cols)} where id = ${id}`;
    return one(tx, id);
  });
}

export async function deleteExpense(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const cur = await one(tx, id);
    if (!cur.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to delete this expense.');
    await tx`delete from public.expenses where id = ${id}`;
    // A document whose expense was deleted can be offered again.
    await tx`update public.confirmed_items set status = 'awaiting_feature', applied_table = null, applied_id = null
              where applied_table = 'expenses' and applied_id = ${id}`;
  });
}

// ── Summary ────────────────────────────────────────────────────────────────
export async function walletSummary(ctx: AuthContext, q: SummaryQuery): Promise<WalletSummaryDto> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, q.householdId);
    const today = now().toISOString().slice(0, 10);
    const to = q.to ?? today;
    const from = q.from ?? `${addMonths(monthKey(to), -11)}-01`;
    const where = filters(tx, h.id, { petId: q.petId, categoryId: q.categoryId, from, to });
    const rows = await tx<
      {
        month: string;
        year: string;
        cat_id: string;
        cat_name: string;
        pet_key: string;
        pet_name: string | null;
        kind: string;
        currency: string;
        cents: string;
        n: number;
      }[]
    >`
      select to_char(e.spent_on, 'YYYY-MM') as month, to_char(e.spent_on, 'YYYY') as year,
             c.id as cat_id, c.name as cat_name, coalesce(e.pet_id::text, 'shared') as pet_key, p.name as pet_name,
             e.kind::text as kind, e.currency, sum(e.amount_cents) as cents, count(*)::int as n
        from ${FROM(tx)} where ${where}
       group by 1, 2, 3, 4, 5, 6, 7, 8`;
    const usd = rows.filter((r) => r.currency === 'USD');
    // Estimated costs dated after today (shown as "coming up", never as spent).
    const [up] = await tx<{ cents: string | null; n: number }[]>`
      select sum(e.amount_cents) as cents, count(*)::int as n from ${FROM(tx)}
       where ${filters(tx, h.id, { petId: q.petId, categoryId: q.categoryId, from: addDays(today, 1) })}
         and e.kind = 'estimated' and e.currency = 'USD'`;
    const roll = (
      key: (r: (typeof rows)[number]) => string,
      label: (r: (typeof rows)[number]) => string,
    ) => {
      const m = new Map<string, WalletTotalsRow>();
      for (const r of usd) {
        const k = key(r);
        const row = m.get(k) ?? {
          key: k,
          label: label(r),
          actualCents: 0,
          estimatedCents: 0,
          count: 0,
        };
        if (r.kind === 'actual') row.actualCents += Number(r.cents);
        else row.estimatedCents += Number(r.cents);
        row.count += r.n;
        m.set(k, row);
      }
      return m;
    };
    const monthsMap = roll(
      (r) => r.month,
      (r) => r.month,
    );
    const byMonth = monthsBetween(monthKey(from), monthKey(to)).map(
      (mo) =>
        monthsMap.get(mo) ?? { key: mo, label: mo, actualCents: 0, estimatedCents: 0, count: 0 },
    );
    const sortDesc = (a: WalletTotalsRow, b: WalletTotalsRow) =>
      b.actualCents - a.actualCents || b.estimatedCents - a.estimatedCents;
    const other = new Map<string, { currency: string; actualCents: number; count: number }>();
    for (const r of rows.filter((x) => x.currency !== 'USD' && x.kind === 'actual')) {
      const o = other.get(r.currency) ?? { currency: r.currency, actualCents: 0, count: 0 };
      o.actualCents += Number(r.cents);
      o.count += r.n;
      other.set(r.currency, o);
    }
    return {
      from,
      to,
      currency: 'USD',
      actualCents: usd.filter((r) => r.kind === 'actual').reduce((a, r) => a + Number(r.cents), 0),
      estimatedCents: usd
        .filter((r) => r.kind === 'estimated')
        .reduce((a, r) => a + Number(r.cents), 0),
      count: usd.reduce((a, r) => a + r.n, 0),
      byMonth,
      byYear: [
        ...roll(
          (r) => r.year,
          (r) => r.year,
        ).values(),
      ].sort((a, b) => a.key.localeCompare(b.key)),
      byCategory: [
        ...roll(
          (r) => r.cat_id,
          (r) => r.cat_name,
        ).values(),
      ].sort(sortDesc),
      byPet: [
        ...roll(
          (r) => r.pet_key,
          (r) => r.pet_name ?? 'Shared',
        ).values(),
      ].sort(sortDesc),
      otherCurrencies: [...other.values()],
      upcomingEstimatedCents: Number(up?.cents ?? 0),
      upcomingCount: up?.n ?? 0,
    };
  });
}

// ── Ready to add (confirmed documents from the Care Inbox) ──────────────────
export async function moneyReady(
  ctx: AuthContext,
  householdId?: string,
): Promise<MoneyReadyItemDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await tx<
      {
        document_id: string;
        title: string;
        document_type: string | null;
        document_date: Date | null;
        pet_id: string;
        pet_name: string;
        kind: string;
        data: Record<string, { normalized?: unknown; value?: unknown }>;
      }[]
    >`
      select ci.document_id, d.title, d.document_type::text, d.document_date, d.pet_id, p.name as pet_name, ci.kind, ci.data
        from public.confirmed_items ci
        join public.pet_documents d on d.id = ci.document_id
        join public.pets p on p.id = d.pet_id
       where ci.household_id = ${h.id} and ci.status = 'awaiting_feature'
         and ci.kind in ('invoice_totals', 'line_item', 'insurance')
         and public.pp_has_pet_perm(d.pet_id, 'manage_expenses')
       order by d.document_date desc nulls last, ci.created_at`;
    if (!rows.length) return [];
    const facts = await tx<
      { document_id: string; data: Record<string, { normalized?: unknown; value?: unknown }> }[]
    >`
      select document_id, data from public.confirmed_items
       where document_id = any(${[...new Set(rows.map((r) => r.document_id))]}) and kind = 'document_facts'`;
    const clinic = (docId: string) => {
      const f = facts.find((x) => x.document_id === docId)?.data;
      return (f?.clinic_name?.value ?? f?.provider_name?.value ?? null) as string | null;
    };
    const v = (d: Record<string, { normalized?: unknown; value?: unknown }>, k: string) =>
      d[k]?.normalized ?? d[k]?.value ?? null;
    const out = new Map<string, MoneyReadyItemDto>();
    for (const r of rows) {
      const money = r.kind !== 'insurance';
      const kind: MoneyReadyItemDto['kind'] = !money
        ? 'insurance'
        : r.document_type === 'vet_estimate'
          ? 'estimate'
          : 'expense';
      const key = `${r.document_id}:${money ? 'money' : 'insurance'}`;
      const item = out.get(key) ?? {
        documentId: r.document_id,
        documentTitle: r.title,
        documentType: r.document_type,
        documentDate: dateStr(r.document_date),
        petId: r.pet_id,
        petName: r.pet_name,
        kind,
        suggestion: {
          amountCents: null,
          provider: clinic(r.document_id),
          spentOn: dateStr(r.document_date),
          lineCount: 0,
        },
      };
      if (r.kind === 'invoice_totals') {
        const total = dollarsToCents(v(r.data, 'total'));
        const paid = dollarsToCents(v(r.data, 'amount_paid'));
        item.suggestion.totalCents = total;
        item.suggestion.paidCents = paid;
        item.suggestion.balanceDueCents = dollarsToCents(v(r.data, 'balance_due'));
        item.suggestion.amountCents = paid ?? total;
      } else if (r.kind === 'line_item')
        item.suggestion.lineCount = (item.suggestion.lineCount ?? 0) + 1;
      else {
        item.suggestion.insurerName = (v(r.data, 'insurance_provider') as string | null) ?? null;
        item.suggestion.policyNumber =
          (v(r.data, 'insurance_policy_number') as string | null) ?? null;
        item.suggestion.claimNumber =
          (v(r.data, 'insurance_claim_number') as string | null) ?? null;
      }
      out.set(key, item);
    }
    return [...out.values()];
  });
}

export async function dismissReady(
  ctx: AuthContext,
  documentId: string,
  kind: 'money' | 'insurance',
): Promise<void> {
  await withUser(ctx, async (tx) => {
    const kinds = kind === 'money' ? ['invoice_totals', 'line_item'] : ['insurance'];
    const r = await tx`update public.confirmed_items set status = 'dismissed'
                        where document_id = ${documentId} and status = 'awaiting_feature' and kind = any(${kinds})
                          and public.pp_has_pet_perm(pet_id, 'manage_expenses')
                        returning id`;
    if (!r.length) throw new AppError('NOT_FOUND');
  });
}

/** The confirmed line items of a document, for building a vet estimate from it. */
export async function confirmedLines(
  tx: Tx,
  documentId: string,
): Promise<
  {
    description: string;
    quantity: number | null;
    unitPriceCents: number | null;
    amountCents: number | null;
    discount: boolean;
    list: string;
  }[]
> {
  const rows = await tx<
    { data: Record<string, { normalized?: unknown; value?: unknown } | unknown> }[]
  >`
    select data from public.confirmed_items where document_id = ${documentId} and kind = 'line_item' and status <> 'dismissed'
     order by (data ->> 'list'), (data ->> 'index')::int`;
  const get = (d: Record<string, unknown>, k: string) => {
    const f = d[k] as { normalized?: unknown; value?: unknown } | undefined;
    return f?.normalized ?? f?.value ?? null;
  };
  return rows
    .map(({ data }) => {
      const desc = String(get(data, 'description') ?? '').trim();
      const rawAmt = get(data, 'amount');
      return {
        description: desc,
        quantity:
          get(data, 'quantity') == null || Number.isNaN(Number(get(data, 'quantity')))
            ? null
            : Number(get(data, 'quantity')),
        unitPriceCents: dollarsToCents(get(data, 'unit_price')),
        amountCents: dollarsToCents(rawAmt),
        discount: Number(rawAmt) < 0,
        list: String((data as { list?: string }).list ?? 'line_items'),
      };
    })
    .filter((l) => l.description);
}

// ── Reports ─────────────────────────────────────────────────────────────────
export async function exportExpensesCsv(ctx: AuthContext, q: ExpenseQuery): Promise<string> {
  const all: ExpenseDto[] = [];
  for (let offset = 0; offset < 20_000; offset += 200) {
    const page = await listExpenses(ctx, { ...q, limit: 200, offset, sort: 'date_asc' });
    all.push(...page.data);
    if (page.data.length < 200) break;
  }
  const head = [
    'Date',
    'Pet',
    'Category',
    'Paid or estimated',
    'Amount',
    'Currency',
    'Provider',
    'Description',
    'Payment notes',
    'Receipt',
    'Added by',
  ];
  const lines = [head.map(csvCell).join(',')];
  for (const e of all)
    lines.push(
      [
        e.spentOn,
        e.petName ?? 'Shared',
        e.categoryName,
        EXPENSE_KIND_LABEL[e.kind],
        (e.amountCents / 100).toFixed(2),
        e.currency,
        e.provider,
        e.description,
        e.paymentNotes,
        e.receiptTitle,
        e.createdByName,
      ]
        .map(csvCell)
        .join(','),
    );
  return `${lines.join('\r\n')}\r\n`;
}

export async function walletReportPdf(
  ctx: AuthContext,
  q: SummaryQuery & { kind?: 'actual' | 'estimated' },
): Promise<Uint8Array> {
  const summary = await walletSummary(ctx, q);
  const list = await listExpenses(ctx, {
    householdId: q.householdId,
    petId: q.petId,
    categoryId: q.categoryId,
    kind: q.kind,
    from: summary.from,
    to: summary.to,
    sort: 'date_asc',
    limit: 200,
    offset: 0,
  });
  const pdf = await TextPdf.create('Pet expense report');
  pdf.text('Pet expense report', { size: 20, bold: true });
  pdf.text(
    `${summary.from} to ${summary.to} - prepared ${now().toISOString().slice(0, 10)} with PawPilot`,
    { muted: true, gap: 6 },
  );
  pdf.text(`Paid: ${formatMoney(summary.actualCents)}`, { bold: true });
  if (summary.estimatedCents)
    pdf.text(`Estimated (not yet paid, not counted above): ${formatMoney(summary.estimatedCents)}`);
  for (const o of summary.otherCurrencies)
    pdf.text(
      `Also paid in ${o.currency}: ${formatMoney(o.actualCents, o.currency)} (${o.count} expenses, not included in the totals)`,
    );
  pdf.heading('By category');
  pdf.table(
    ['Category', 'Expenses', 'Paid'],
    summary.byCategory.map((r) => [r.label, String(r.count), formatMoney(r.actualCents)]),
    [0.6, 0.15, 0.25],
  );
  pdf.heading('By pet');
  pdf.table(
    ['Pet', 'Expenses', 'Paid'],
    summary.byPet.map((r) => [r.label, String(r.count), formatMoney(r.actualCents)]),
    [0.6, 0.15, 0.25],
  );
  pdf.heading('By month');
  pdf.table(
    ['Month', 'Paid'],
    summary.byMonth.map((r) => [r.key, formatMoney(r.actualCents)]),
    [0.7, 0.3],
  );
  pdf.heading(
    `Expenses${list.total > list.data.length ? ` (first ${list.data.length} of ${list.total})` : ''}`,
  );
  pdf.table(
    ['Date', 'Pet', 'Category', 'Provider / description', 'Amount'],
    list.data.map((e) => [
      e.spentOn,
      e.petName ?? 'Shared',
      e.categoryName + (e.kind === 'estimated' ? ' (estimated)' : ''),
      [e.provider, e.description].filter(Boolean).join(' - '),
      formatMoney(e.amountCents, e.currency),
    ]),
    [0.13, 0.14, 0.2, 0.36, 0.17],
  );
  pdf.footer('PawPilot expense report');
  return pdf.save();
}
