import { z } from 'zod';
import { isoDate, latestAllowedDate } from './pets';

/**
 * Pet Wallet (M12), insurance & claims, cost forecast (M19).
 * Money is always stored as whole cents (integers); only the edges format or parse it.
 */

// ── Money formatting and parsing ────────────────────────────────────────────
export const MAX_CENTS = 100_000_000; // $1,000,000 — far beyond any single pet expense

export function formatMoney(
  cents: number | null | undefined,
  currency = 'USD',
  opts: { whole?: boolean } = {},
): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: opts.whole ? 0 : 2,
    maximumFractionDigits: opts.whole ? 0 : 2,
  }).format(cents / 100);
}

/**
 * "$1,234.56", "1234.5", "1,234", " 12 " → cents. Returns null for anything that isn't a plain
 * non-negative amount (no guessing at "about 300" or "300-400").
 */
export function parseMoneyToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number')
    return Number.isFinite(input) && input >= 0 ? Math.round(input * 100) : null;
  const s = input
    .trim()
    .replace(/^usd\s*/i, '')
    .replace(/\s*usd$/i, '')
    .replace(/^\$\s*/, '')
    .replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return cents <= MAX_CENTS ? cents : null;
}

/** Cents as an editable string ("1234.50"), for form fields. */
export const centsToInput = (cents: number | null | undefined) =>
  cents === null || cents === undefined ? '' : (cents / 100).toFixed(2);

const cents = z
  .number()
  .int()
  .min(0, 'Amounts can’t be negative.')
  .max(MAX_CENTS, 'That amount is too large.');
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const currency = z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code like USD.');

// ── Categories ──────────────────────────────────────────────────────────────
export const SYSTEM_CATEGORY_SLUGS = [
  'vet_visits',
  'medication',
  'food',
  'grooming',
  'insurance_premiums',
  'supplies',
  'preventive_care',
  'emergency_care',
  'other',
] as const;
export type SystemCategorySlug = (typeof SYSTEM_CATEGORY_SLUGS)[number];

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, 'Give the category a name.').max(60),
});

export interface ExpenseCategoryDto {
  id: string;
  name: string;
  slug: string;
  icon: string;
  isSystem: boolean;
  archived: boolean;
}

// ── Expenses ────────────────────────────────────────────────────────────────
export const EXPENSE_KINDS = ['actual', 'estimated'] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];
export const EXPENSE_KIND_LABEL: Record<ExpenseKind, string> = {
  actual: 'Paid',
  estimated: 'Estimated',
};

const expenseFields = {
  petId: z.uuid().nullable(),
  kind: z.enum(EXPENSE_KINDS),
  amountCents: cents,
  currency,
  spentOn: isoDate,
  categoryId: z.uuid('Choose a category.'),
  provider: text(160),
  description: text(1000),
  paymentNotes: text(1000),
  receiptDocumentId: z.uuid().nullish(),
  vetEstimateId: z.uuid().nullish(),
};

export const expenseCreateSchema = z
  .object({
    ...expenseFields,
    kind: expenseFields.kind.default('actual'),
    currency: expenseFields.currency.default('USD'),
    householdId: z.uuid().optional(),
    /** When it comes from a confirmed document (Ready to add). */
    fromReadyDocumentId: z.uuid().optional(),
  })
  .refine((v) => v.kind !== 'actual' || v.spentOn <= latestAllowedDate(), {
    path: ['spentOn'],
    message: 'A paid expense can’t be in the future. Mark it as estimated instead.',
  });

// No defaults here: zod applies defaults inside .partial(), which would reset fields on edit.
export const expenseUpdateSchema = z
  .object(expenseFields)
  .partial()
  .refine((v) => !(v.kind === 'actual' && v.spentOn && v.spentOn > latestAllowedDate()), {
    path: ['spentOn'],
    message: 'A paid expense can’t be in the future. Mark it as estimated instead.',
  });

export const EXPENSE_SORTS = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'] as const;
export const expenseQuerySchema = z.object({
  householdId: z.uuid().optional(),
  petId: z.union([z.uuid(), z.literal('shared')]).optional(),
  categoryId: z.uuid().optional(),
  kind: z.enum(EXPENSE_KINDS).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(EXPENSE_SORTS).default('date_desc'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;

export interface ExpenseDto {
  id: string;
  householdId: string;
  petId: string | null;
  petName: string | null;
  kind: ExpenseKind;
  amountCents: number;
  currency: string;
  spentOn: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  provider: string | null;
  description: string | null;
  paymentNotes: string | null;
  receiptDocumentId: string | null;
  receiptTitle: string | null;
  vetEstimateId: string | null;
  provenance: 'owner_entered' | 'document_confirmed' | 'system' | 'ai_unconfirmed';
  createdByName: string | null;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTotalsRow {
  key: string;
  label: string;
  actualCents: number;
  estimatedCents: number;
  count: number;
}
/** One period of the Wallet summary. Estimates never count toward "spent". */
export interface WalletSummaryDto {
  from: string;
  to: string;
  currency: string;
  actualCents: number;
  estimatedCents: number;
  count: number;
  byMonth: WalletTotalsRow[]; // key YYYY-MM, every month in the range (zeros included)
  byYear: WalletTotalsRow[];
  byCategory: WalletTotalsRow[];
  byPet: WalletTotalsRow[]; // key = pet id or 'shared'
  otherCurrencies: { currency: string; actualCents: number; count: number }[];
  /** Estimated costs dated after today, whatever the period (planned, not spent). */
  upcomingEstimatedCents: number;
  upcomingCount: number;
}

export const walletSummaryQuerySchema = z.object({
  householdId: z.uuid().optional(),
  petId: z.union([z.uuid(), z.literal('shared')]).optional(),
  categoryId: z.uuid().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

// ── Insurance ───────────────────────────────────────────────────────────────
export const PREMIUM_INTERVALS = ['monthly', 'quarterly', 'annual'] as const;
export type PremiumInterval = (typeof PREMIUM_INTERVALS)[number];
export const PREMIUM_INTERVAL_LABEL: Record<PremiumInterval, string> = {
  monthly: 'per month',
  quarterly: 'every 3 months',
  annual: 'per year',
};
export const DEDUCTIBLE_TYPES = ['annual', 'per_condition', 'per_incident', 'other'] as const;
export const DEDUCTIBLE_TYPE_LABEL: Record<(typeof DEDUCTIBLE_TYPES)[number], string> = {
  annual: 'Per year',
  per_condition: 'Per condition',
  per_incident: 'Per incident',
  other: 'Other',
};

const policyFields = {
  petId: z.uuid('Choose a pet.'),
  insurerName: z.string().trim().min(1, 'Enter the insurance company.').max(120),
  planName: text(120),
  policyNumber: text(80),
  startDate: isoDate.nullish(),
  renewalDate: isoDate.nullish(),
  premiumCents: cents.nullish(),
  premiumInterval: z.enum(PREMIUM_INTERVALS).nullish(),
  deductibleCents: cents.nullish(),
  deductibleType: z.enum(DEDUCTIBLE_TYPES).nullish(),
  reimbursementRatePct: z.number().min(0).max(100).nullish(),
  annualLimitCents: cents.nullish(),
  coverageDetails: text(4000),
  reimbursementInfo: text(2000),
  notes: text(2000),
  status: z.enum(['active', 'ended']),
  remindRenewal: z.boolean(),
  renewalLeadDays: z.number().int().min(0).max(90),
  insurerContactId: z.uuid().nullish(),
  documentIds: z.array(z.uuid()).max(20),
};
const premiumPair = (v: { premiumCents?: number | null; premiumInterval?: string | null }) =>
  (v.premiumCents === undefined && v.premiumInterval === undefined) ||
  (v.premiumCents == null) === (v.premiumInterval == null);
const datesInOrder = (v: { startDate?: string | null; renewalDate?: string | null }) =>
  !v.startDate || !v.renewalDate || v.renewalDate >= v.startDate;

export const policyCreateSchema = z
  .object({
    ...policyFields,
    status: policyFields.status.default('active'),
    remindRenewal: policyFields.remindRenewal.default(true),
    renewalLeadDays: policyFields.renewalLeadDays.default(14),
    documentIds: policyFields.documentIds.default([]),
    fromReadyDocumentId: z.uuid().optional(),
  })
  .refine(premiumPair, { path: ['premiumInterval'], message: 'Say how often the premium is paid.' })
  .refine(datesInOrder, {
    path: ['renewalDate'],
    message: 'The renewal date can’t be before the start date.',
  });
export const policyUpdateSchema = z
  .object(policyFields)
  .omit({ petId: true })
  .partial()
  .refine(premiumPair, { path: ['premiumInterval'], message: 'Say how often the premium is paid.' })
  .refine(datesInOrder, {
    path: ['renewalDate'],
    message: 'The renewal date can’t be before the start date.',
  });

export interface PolicyDto {
  id: string;
  petId: string;
  petName: string;
  insurerName: string;
  planName: string | null;
  policyNumber: string | null;
  startDate: string | null;
  renewalDate: string | null;
  premiumCents: number | null;
  premiumInterval: PremiumInterval | null;
  deductibleCents: number | null;
  deductibleType: (typeof DEDUCTIBLE_TYPES)[number] | null;
  reimbursementRatePct: number | null;
  annualLimitCents: number | null;
  coverageDetails: string | null;
  reimbursementInfo: string | null;
  notes: string | null;
  status: 'active' | 'ended';
  remindRenewal: boolean;
  renewalLeadDays: number;
  insurerContactId: string | null;
  documents: { id: string; title: string }[];
  claimCount: number;
  provenance: string;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Shown wherever insurance figures appear (M12-48). */
export const INSURANCE_NOTICE =
  'PawPilot keeps track of what you enter. Only your insurance company can say what is covered or what they will reimburse.';

export const CLAIM_STATUSES = [
  'draft',
  'submitted',
  'in_review',
  'approved',
  'partially_approved',
  'denied',
  'paid',
  'closed',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  draft: 'Preparing',
  submitted: 'You submitted it',
  in_review: 'Insurer reviewing',
  approved: 'Approved',
  partially_approved: 'Partly approved',
  denied: 'Denied',
  paid: 'Reimbursement received',
  closed: 'Closed',
};

const claimFields = {
  petId: z.uuid('Choose a pet.'),
  policyId: z.uuid().nullish(),
  title: z.string().trim().min(1, 'Give the claim a short name.').max(120),
  claimReference: text(80),
  claimDate: isoDate.nullish(),
  incidentDate: isoDate.nullish(),
  claimedAmountCents: cents.nullish(),
  reimbursedAmountCents: cents.nullish(),
  status: z.enum(CLAIM_STATUSES),
  notes: text(4000),
};
export const claimCreateSchema = z.object({
  ...claimFields,
  status: claimFields.status.default('draft'),
});
export const claimUpdateSchema = z.object(claimFields).omit({ petId: true }).partial();

export const CLAIM_DOC_ROLES = ['invoice', 'medical_record', 'prescription', 'other'] as const;
export type ClaimDocRole = (typeof CLAIM_DOC_ROLES)[number];
export const CLAIM_DOC_ROLE_LABEL: Record<ClaimDocRole, string> = {
  invoice: 'Invoices',
  medical_record: 'Medical records',
  prescription: 'Prescriptions',
  other: 'Other supporting documents',
};

export const claimPackSchema = z.object({
  documents: z
    .array(
      z.object({
        documentId: z.uuid(),
        role: z.enum(CLAIM_DOC_ROLES),
        checklistDone: z.boolean().default(false),
      }),
    )
    .max(60, 'A claim pack can hold up to 60 documents.'),
  /** Chronological (by document date) or the order given. */
  order: z.enum(['chronological', 'custom']).default('chronological'),
});

export interface ClaimDocumentDto {
  documentId: string;
  title: string;
  documentType: string | null;
  documentDate: string | null;
  mimeType: string;
  pageCount: number | null;
  role: ClaimDocRole;
  sortOrder: number;
  checklistDone: boolean;
}
export interface ClaimDto {
  id: string;
  petId: string;
  petName: string;
  policyId: string | null;
  insurerName: string | null;
  policyNumber: string | null;
  title: string;
  claimReference: string | null;
  claimDate: string | null;
  incidentDate: string | null;
  claimedAmountCents: number | null;
  reimbursedAmountCents: number | null;
  status: ClaimStatus;
  statusUpdatedAt: string;
  notes: string | null;
  documents: ClaimDocumentDto[];
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Words shown next to every Claim Pack action (M12-58). */
export const CLAIM_PACK_NOTICE =
  'PawPilot builds the pack for you to send. It never submits a claim to an insurance company.';

/** What the Claim Pack checklist asks the owner to confirm (M12-55). */
export function claimChecklist(
  docs: Pick<ClaimDocumentDto, 'role'>[],
): { key: string; label: string; done: boolean }[] {
  const has = (r: ClaimDocRole) => docs.some((d) => d.role === r);
  return [
    { key: 'invoice', label: 'An itemized invoice for the visit', done: has('invoice') },
    {
      key: 'medical_record',
      label: 'The medical record or visit notes',
      done: has('medical_record'),
    },
    {
      key: 'prescription',
      label: 'Prescriptions, if medication was prescribed',
      done: has('prescription'),
    },
    {
      key: 'form',
      label: 'Your insurer’s own claim form (download it from their website)',
      done: false,
    },
  ];
}

// ── Cost forecast ───────────────────────────────────────────────────────────
export const FORECAST_FREQUENCIES = ['once', 'weekly', 'monthly', 'quarterly', 'yearly'] as const;
export type ForecastFrequency = (typeof FORECAST_FREQUENCIES)[number];
export const FORECAST_FREQUENCY_LABEL: Record<ForecastFrequency, string> = {
  once: 'Once',
  weekly: 'Every week',
  monthly: 'Every month',
  quarterly: 'Every 3 months',
  yearly: 'Every year',
};
export const FORECAST_SOURCES = [
  'owner',
  'recurring_expense',
  'medication',
  'insurance_premium',
  'preventive_care',
  'known_upcoming',
] as const;
export type ForecastSource = (typeof FORECAST_SOURCES)[number];
export const FORECAST_SOURCE_LABEL: Record<ForecastSource, string> = {
  owner: 'You added',
  recurring_expense: 'From a repeating expense',
  medication: 'Medication cost you entered',
  insurance_premium: 'Insurance premium',
  preventive_care: 'Routine care',
  known_upcoming: 'Upcoming known cost',
};

/** M19-11 — shown on every forecast. */
export const FORECAST_NOTICE = 'Estimate — not a guarantee of future costs.';

const forecastItemFields = {
  petId: z.uuid().nullable(),
  categoryId: z.uuid('Choose a category.'),
  label: z.string().trim().min(1, 'Say what the cost is for.').max(120),
  amountCents: cents,
  frequency: z.enum(FORECAST_FREQUENCIES),
  startsOn: isoDate,
  endsOn: isoDate.nullish(),
  source: z.enum(FORECAST_SOURCES),
  sourceId: z.uuid().nullish(),
  notes: text(500),
};
const endsAfterStart = (v: { startsOn?: string; endsOn?: string | null }) =>
  !v.startsOn || !v.endsOn || v.endsOn >= v.startsOn;
export const forecastItemCreateSchema = z
  .object({ ...forecastItemFields, source: forecastItemFields.source.default('owner') })
  .refine(endsAfterStart, { path: ['endsOn'], message: 'The end can’t be before the start.' });
export const forecastItemUpdateSchema = z
  .object(forecastItemFields)
  .partial()
  .refine(endsAfterStart, { path: ['endsOn'], message: 'The end can’t be before the start.' });
export const forecastCreateSchema = z.object({
  name: z.string().trim().min(1).max(80).default('My forecast'),
  petId: z.uuid().nullish(),
  horizonMonths: z.number().int().min(1).max(36).default(12),
  /** Pre-fill with suggestions from medications, insurance, routine care and repeating expenses. */
  prefill: z.boolean().default(true),
});
export const forecastUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  horizonMonths: z.number().int().min(1).max(36).optional(),
});

export interface ForecastItemDto {
  id: string;
  petId: string | null;
  petName: string | null;
  categoryId: string;
  categoryName: string;
  label: string;
  amountCents: number;
  frequency: ForecastFrequency;
  startsOn: string;
  endsOn: string | null;
  source: ForecastSource;
  sourceId: string | null;
  notes: string | null;
  monthlyAverageCents: number;
}
export interface ForecastMonthDto {
  month: string; // YYYY-MM
  estimatedCents: number;
  /** Actual (paid) spending in that month, for months that have happened. */
  actualCents: number | null;
}
export interface ForecastDto {
  id: string;
  name: string;
  petId: string | null;
  horizonMonths: number;
  startMonth: string;
  items: ForecastItemDto[];
  months: ForecastMonthDto[];
  estimatedTotalCents: number;
  estimatedMonthlyAverageCents: number;
  estimatedYearlyCents: number;
  byCategory: { categoryId: string; categoryName: string; estimatedCents: number }[];
  canEdit: boolean;
  updatedAt: string;
}
export interface ForecastSuggestionDto {
  key: string;
  source: ForecastSource;
  sourceId: string | null;
  petId: string | null;
  petName: string | null;
  categorySlug: SystemCategorySlug;
  label: string;
  amountCents: number | null; // null = PawPilot doesn't know the cost; you enter it
  frequency: ForecastFrequency;
  startsOn: string;
  why: string;
}

// Month arithmetic on "YYYY-MM" keys.
export function monthKey(date: string): string {
  return date.slice(0, 7);
}
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}
export function monthsBetween(fromMonth: string, toMonth: string): string[] {
  const out: string[] = [];
  for (let m = fromMonth; m <= toMonth && out.length < 600; m = addMonths(m, 1)) out.push(m);
  return out;
}
const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/**
 * How much of a planned cost falls in each month of the window. Weekly costs count the actual
 * number of that weekday's occurrences in the month (4 or 5); monthly/quarterly/yearly costs fall
 * in the start month's cycle; a cost never lands before it starts or after it ends.
 */
export function forecastByMonth(
  item: {
    amountCents: number;
    frequency: ForecastFrequency;
    startsOn: string;
    endsOn?: string | null;
  },
  months: string[],
): number[] {
  const startMonth = monthKey(item.startsOn);
  const endMonth = item.endsOn ? monthKey(item.endsOn) : null;
  return months.map((month) => {
    if (month < startMonth || (endMonth && month > endMonth)) return 0;
    const [sy, sm] = startMonth.split('-').map(Number) as [number, number];
    const [y, m] = month.split('-').map(Number) as [number, number];
    const diff = (y - sy) * 12 + (m - sm);
    switch (item.frequency) {
      case 'once':
        return diff === 0 ? item.amountCents : 0;
      case 'monthly':
        return item.amountCents;
      case 'quarterly':
        return diff % 3 === 0 ? item.amountCents : 0;
      case 'yearly':
        return diff % 12 === 0 ? item.amountCents : 0;
      case 'weekly': {
        // Count dates d in this month with d >= startsOn, d <= endsOn, (d - startsOn) % 7 === 0.
        const start = Date.parse(`${item.startsOn}T00:00:00Z`);
        const end = item.endsOn ? Date.parse(`${item.endsOn}T00:00:00Z`) : Number.POSITIVE_INFINITY;
        let count = 0;
        for (let day = 1; day <= daysInMonth(month); day++) {
          const t = Date.UTC(y, m - 1, day);
          if (t < start || t > end) continue;
          if (Math.round((t - start) / 86_400_000) % 7 === 0) count++;
        }
        return count * item.amountCents;
      }
    }
  });
}

/** A plain monthly average for one planned cost (used for "about $X a month"). */
export function monthlyAverage(item: {
  amountCents: number;
  frequency: ForecastFrequency;
}): number {
  switch (item.frequency) {
    case 'once':
      return 0;
    case 'weekly':
      return Math.round((item.amountCents * 52) / 12);
    case 'monthly':
      return item.amountCents;
    case 'quarterly':
      return Math.round(item.amountCents / 3);
    case 'yearly':
      return Math.round(item.amountCents / 12);
  }
}

/** Premium as a forecast item (an annual premium → yearly, etc.). */
export function premiumToFrequency(interval: PremiumInterval): ForecastFrequency {
  return interval === 'monthly' ? 'monthly' : interval === 'quarterly' ? 'quarterly' : 'yearly';
}

// ── Reports ─────────────────────────────────────────────────────────────────
export const walletReportQuerySchema = walletSummaryQuerySchema.extend({
  format: z.enum(['csv', 'pdf']).default('csv'),
  kind: z.enum(EXPENSE_KINDS).optional(),
});

/** Neutralize spreadsheet formulas in CSV cells (same rule as Phase 4 exports). */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ── Ready to add (Phase 3 → 6 hand-over) ────────────────────────────────────
export interface MoneyReadyItemDto {
  /** One entry per confirmed document. */
  documentId: string;
  documentTitle: string;
  documentType: string | null;
  documentDate: string | null;
  petId: string;
  petName: string;
  kind: 'expense' | 'estimate' | 'insurance';
  suggestion: {
    amountCents: number | null;
    totalCents?: number | null;
    provider: string | null;
    spentOn: string | null;
    lineCount?: number;
    insurerName?: string | null;
    policyNumber?: string | null;
    claimNumber?: string | null;
    paidCents?: number | null;
    balanceDueCents?: number | null;
  };
}
