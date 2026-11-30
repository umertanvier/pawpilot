/**
 * Documents, the Care Inbox and AI extraction (Modules 4 & 5). Shared by web, mobile and API.
 */
import { z } from 'zod';

// ── Document types & statuses ───────────────────────────────────────────────
export const DOCUMENT_TYPES = [
  'vet_invoice',
  'vet_estimate',
  'vaccination_certificate',
  'prescription',
  'discharge_summary',
  'lab_report',
  'blood_test',
  'imaging',
  'treatment_plan',
  'medication_instructions',
  'preventive_care_record',
  'insurance_policy_document',
  'insurance_claim_document',
  'visit_summary',
  'adoption_record',
  'other',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  vet_invoice: 'Vet invoice',
  vet_estimate: 'Vet estimate',
  vaccination_certificate: 'Vaccination certificate',
  prescription: 'Prescription',
  discharge_summary: 'Discharge summary',
  lab_report: 'Lab report',
  blood_test: 'Blood test',
  imaging: 'Imaging (X-ray, ultrasound…)',
  treatment_plan: 'Treatment plan',
  medication_instructions: 'Medication instructions',
  preventive_care_record: 'Preventive care record',
  insurance_policy_document: 'Insurance policy',
  insurance_claim_document: 'Insurance claim',
  visit_summary: 'Visit summary',
  adoption_record: 'Adoption record',
  other: 'Other',
};

export const DOCUMENT_STATUSES = [
  'uploaded',
  'queued',
  'processing',
  'review_required',
  'confirmed',
  'failed',
  'archived',
  'cancelled',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = {
  uploaded: 'Saved',
  queued: 'Waiting to be read',
  processing: 'Reading…',
  review_required: 'Ready to review',
  confirmed: 'Confirmed',
  failed: 'Couldn’t read',
  archived: 'Archived',
  cancelled: 'Reading stopped',
};

export const ACCEPTED_DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type AcceptedDocumentType = (typeof ACCEPTED_DOCUMENT_TYPES)[number];
/** Upload pieces stay under hosting request limits (4.5 MB on Vercel). */
export const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
/** One scanned page (already shrunk on the phone). */
export const MAX_SCAN_PAGE_BYTES = 4 * 1024 * 1024;
export const MAX_SCAN_PAGES = 30;

export const DOCUMENT_SOURCES = ['upload', 'camera_scan', 'email_forward'] as const;

// ── Input schemas ───────────────────────────────────────────────────────────
const uuid = z.uuid('Please choose a pet.');

export const uploadStartSchema = z
  .object({
    petId: uuid,
    filename: z.string().trim().min(1, 'The file needs a name.').max(255),
    contentType: z.string().trim().max(100),
    sizeBytes: z.number().int().positive('The file is empty.'),
    mode: z.enum(['file', 'scan']).default('file'),
    pageCount: z.number().int().min(1).max(MAX_SCAN_PAGES).optional(),
  })
  .refine((v) => v.mode === 'file' || v.pageCount !== undefined, {
    path: ['pageCount'],
    message: 'Scans need at least one page.',
  });
export type UploadStartInput = z.input<typeof uploadStartSchema>;

export const uploadCompleteSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  readNow: z.boolean().default(true),
});

const tag = z.string().trim().min(1).max(40, 'Keep each label under 40 characters.');

export const documentUpdateSchema = z
  .object({
    title: z.string().trim().min(1, 'Please enter a name.').max(200).optional(),
    categoryTags: z.array(tag).max(20, 'Up to 20 labels.').optional(),
    petId: z.uuid().optional(),
    documentType: z.enum(DOCUMENT_TYPES).optional(),
    documentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Please enter a valid date.')
      .nullable()
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });
export type DocumentUpdateInput = z.input<typeof documentUpdateSchema>;

export const DOCUMENT_SORTS = ['newest', 'oldest', 'document_date', 'title'] as const;
export type DocumentSort = (typeof DOCUMENT_SORTS)[number];
export const DOCUMENT_SORT_LABEL: Record<DocumentSort, string> = {
  newest: 'Newest uploaded',
  oldest: 'Oldest uploaded',
  document_date: 'Document date',
  title: 'Name (A–Z)',
};

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-03-14.');
export const documentListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  petId: z.uuid().optional(),
  type: z.enum(DOCUMENT_TYPES).optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  from: isoDay.optional(),
  to: isoDay.optional(),
  archived: z.enum(['true', 'false']).optional(),
  sort: z.enum(DOCUMENT_SORTS).default('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type DocumentListQuery = z.input<typeof documentListQuerySchema>;

export const duplicateResolveSchema = z.object({
  resolution: z.enum(['kept_both', 'removed_new', 'removed_existing', 'dismissed']),
});

export const deleteDocumentSchema = z.object({ confirm: z.literal(true) });

// ── Extraction (what the AI read) ───────────────────────────────────────────
/** One extracted value with its evidence. `quote` is the exact text on the document. */
export interface ExtractedField {
  value: string | null;
  /** Machine-friendly version (ISO date, number) when the value could be understood. */
  normalized: string | number | null;
  page: number | null;
  quote: string | null;
  confidence: number;
  needsReview: boolean;
  reason: string | null;
}

export const FIELD_KEYS = [
  'clinic_name',
  'clinic_phone',
  'clinic_address',
  'provider_name',
  'document_date',
  'visit_date',
  'patient_weight',
  'subtotal',
  'tax',
  'discount',
  'total',
  'amount_paid',
  'balance_due',
  'payment_terms',
  'exclusions',
  'insurance_provider',
  'insurance_policy_number',
  'insurance_claim_number',
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
export const FIELD_LABEL: Record<FieldKey, string> = {
  clinic_name: 'Clinic',
  clinic_phone: 'Clinic phone',
  clinic_address: 'Clinic address',
  provider_name: 'Veterinarian',
  document_date: 'Document date',
  visit_date: 'Visit date',
  patient_weight: 'Weight',
  subtotal: 'Subtotal',
  tax: 'Tax',
  discount: 'Discount',
  total: 'Total',
  amount_paid: 'Amount paid',
  balance_due: 'Balance due',
  payment_terms: 'Payment terms (as written)',
  exclusions: 'What it says isn’t included (as written)',
  insurance_provider: 'Insurance company',
  insurance_policy_number: 'Policy number',
  insurance_claim_number: 'Claim number',
};

export const LIST_KINDS = [
  'medications',
  'vaccinations',
  'treatments',
  'line_items',
  'fees',
  'follow_ups',
  'lab_results',
  'conditions',
] as const;
export type ListKind = (typeof LIST_KINDS)[number];

export const LIST_ITEM_FIELDS: Record<ListKind, readonly string[]> = {
  medications: [
    'name',
    'strength',
    'dosage',
    'frequency',
    'route',
    'quantity',
    'refills',
    'start_date',
    'end_date',
    'instructions',
  ],
  vaccinations: ['name', 'date_given', 'next_due_date', 'lot_number', 'manufacturer'],
  treatments: ['description', 'date'],
  line_items: ['description', 'quantity', 'unit_price', 'amount'],
  fees: ['description', 'amount'],
  follow_ups: ['instruction', 'due_date'],
  lab_results: ['test', 'result', 'reference_range', 'flag'],
  conditions: ['condition'],
};

export const LIST_LABEL: Record<ListKind, string> = {
  medications: 'Medications',
  vaccinations: 'Vaccinations',
  treatments: 'Treatments and procedures',
  line_items: 'Invoice items',
  fees: 'Fees',
  follow_ups: 'Follow-up instructions',
  lab_results: 'Lab results',
  conditions: 'Conditions written on the document',
};

export const ITEM_FIELD_LABEL: Record<string, string> = {
  name: 'Name',
  strength: 'Strength',
  dosage: 'Dosage (as written)',
  frequency: 'How often (as written)',
  route: 'How it’s given',
  quantity: 'Quantity',
  refills: 'Refills',
  start_date: 'Start date',
  end_date: 'End date',
  instructions: 'Instructions',
  date_given: 'Date given',
  next_due_date: 'Next due (as written)',
  lot_number: 'Lot number',
  manufacturer: 'Manufacturer',
  description: 'Description',
  date: 'Date',
  unit_price: 'Unit price',
  amount: 'Amount',
  instruction: 'Instruction',
  due_date: 'Due',
  test: 'Test',
  result: 'Result',
  reference_range: 'Normal range',
  flag: 'Flag',
  condition: 'Condition',
};

/** Which fields hold dates / money (for normalizing and validation). */
export const DATE_FIELDS = new Set([
  'document_date',
  'visit_date',
  'start_date',
  'end_date',
  'date_given',
  'next_due_date',
  'date',
  'due_date',
]);
export const MONEY_FIELDS = new Set([
  'subtotal',
  'tax',
  'discount',
  'total',
  'amount_paid',
  'balance_due',
  'unit_price',
  'amount',
]);
/** Fields that must be copied exactly as written (never reworded). */
export const VERBATIM_FIELDS = new Set([
  'dosage',
  'frequency',
  'instructions',
  'next_due_date',
  'payment_terms',
  'exclusions',
]);

export type ExtractedItem = Record<string, ExtractedField>;

export interface PetMatch {
  namesOnDocument: string[];
  matchedPetId: string | null;
  matchedPetName: string | null;
  assignedPetMatches: boolean | null;
}

export interface ValidationIssue {
  path: string | null;
  message: string;
}

export interface ExtractionDto {
  id: string;
  version: number;
  status: 'succeeded' | 'partial' | 'failed';
  classifiedType: DocumentType | null;
  typeConfidence: number | null;
  summary: string | null;
  petMatch: PetMatch | null;
  fields: Partial<Record<FieldKey, ExtractedField>>;
  lists: Partial<Record<ListKind, ExtractedItem[]>>;
  validationIssues: ValidationIssue[];
  injectionSuspected: boolean;
  createdAt: string;
}

export interface DuplicateDto {
  id: string;
  matchKind: 'exact_hash' | 'perceptual' | 'text_similar' | 'metadata';
  similarity: number;
  resolution: string | null;
  other: {
    id: string;
    title: string;
    createdAt: string;
    pageCount: number | null;
    mimeType: string;
  };
}

export interface ConfirmedItemDto {
  id: string;
  kind: string;
  data: Record<string, unknown>;
  status: 'applied' | 'awaiting_feature' | 'dismissed';
  appliedTable: string | null;
  createdAt: string;
}

export interface DocumentPermissionsDto {
  manage: boolean;
}

export interface DocumentListItemDto {
  id: string;
  petId: string;
  petName: string;
  title: string;
  originalFilename: string;
  mimeType: AcceptedDocumentType;
  sizeBytes: number;
  pageCount: number | null;
  documentType: DocumentType | null;
  typeConfirmed: boolean;
  documentDate: string | null;
  status: DocumentStatus;
  statusReason: string | null;
  categoryTags: string[];
  archivedAt: string | null;
  source: (typeof DOCUMENT_SOURCES)[number];
  hasThumbnail: boolean;
  openDuplicates: number;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDto extends DocumentListItemDto {
  clinicContactId: string | null;
  extraction: ExtractionDto | null;
  duplicates: DuplicateDto[];
  confirmedItems: ConfirmedItemDto[];
  permissions: DocumentPermissionsDto;
  ai: { configured: boolean; consent: boolean; canRead: boolean; reasonUnavailable: string | null };
}

// ── Review (confirm / correct / reject) ─────────────────────────────────────
export const REVIEW_ACTIONS = ['confirmed', 'corrected', 'rejected'] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

/** `path` is e.g. `fields.total`, `medications.0.dosage`, `type`. */
export const reviewDecisionSchema = z.object({
  path: z
    .string()
    .max(100)
    .regex(/^(type|fields\.[a-z_]+|[a-z_]+\.\d{1,3}\.[a-z_]+)$/, 'Unknown field.'),
  action: z.enum(REVIEW_ACTIONS),
  value: z.string().trim().max(2000).nullish(),
});

export const reviewSubmitSchema = z.object({
  extractionId: z.uuid(),
  decisions: z.array(reviewDecisionSchema).max(500),
  /** What to do with the clinic: link an existing contact, add a new one, or leave it. */
  clinic: z
    .object({
      action: z.enum(['link', 'create', 'skip']),
      contactId: z.uuid().optional(),
    })
    .default({ action: 'skip' }),
  /** Add the confirmed weight to the pet's weight history. */
  addWeight: z.boolean().default(true),
});
export type ReviewSubmitInput = z.input<typeof reviewSubmitSchema>;

export function confidenceLabel(c: number | null | undefined): 'High' | 'Medium' | 'Low' {
  if (c == null) return 'Low';
  if (c >= 0.9) return 'High';
  if (c >= 0.7) return 'Medium';
  return 'Low';
}

// ── Normalizers (pure, unit-tested) ─────────────────────────────────────────
const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function isoIfValid(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Understands US-style dates as printed on vet paperwork. Returns null when unsure. */
export function parseDocumentDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim().replace(/\s+/g, ' ');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return isoIfValid(+m[1]!, +m[2]!, +m[3]!);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) {
    let y = +m[3]!;
    if (m[3]!.length === 2) y += y >= 70 ? 1900 : 2000;
    return isoIfValid(y, +m[1]!, +m[2]!); // US order: month/day/year
  }
  m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/);
  if (m) {
    const mon = MONTHS[m[1]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[1]!.slice(0, 3).toLowerCase()];
    return mon ? isoIfValid(+m[3]!, mon, +m[2]!) : null;
  }
  m = s.match(/^(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4})$/);
  if (m) {
    const mon = MONTHS[m[2]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[2]!.slice(0, 3).toLowerCase()];
    return mon ? isoIfValid(+m[3]!, mon, +m[1]!) : null;
  }
  return null;
}

/** "$1,234.56", "1234.56", "(12.00)" → number of dollars; null when not a clear amount. */
export function parseMoney(input: string | null | undefined): number | null {
  if (!input) return null;
  const s = input.trim();
  const negative = /^\(.*\)$/.test(s) || /^-/.test(s.replace(/^\$/, '')) || /^\$\s*-/.test(s);
  const cleaned = s.replace(/[()$\s,]|USD/gi, '').replace(/^-/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Math.round(Number(cleaned) * 100) / 100;
  return negative ? -n : n;
}

/** "62.4 lb", "28.3 kg", "62 lbs" → {weight, unit}. */
export function parseWeight(
  input: string | null | undefined,
): { weight: number; unit: 'lb' | 'kg' } | null {
  if (!input) return null;
  const m = input
    .trim()
    .match(/^(\d{1,3}(?:\.\d{1,2})?)\s*(lb|lbs|pounds?|kg|kgs|kilograms?)\.?$/i);
  if (!m) return null;
  const weight = Number(m[1]);
  if (!(weight > 0 && weight < 400)) return null;
  return { weight, unit: /^k/i.test(m[2]!) ? 'kg' : 'lb' };
}

/** Lower-case, collapse whitespace & punctuation — for "does this quote appear in the text?". */
export function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^a-z0-9.%/'"-]+/g, ' ')
    .trim();
}

// ── Assistant ───────────────────────────────────────────────────────────────
export const conversationCreateSchema = z.object({
  petId: z.uuid().nullish(),
  title: z.string().trim().min(1).max(120).optional(),
});
export const conversationUpdateSchema = z.object({
  title: z.string().trim().min(1, 'Please enter a name.').max(120),
});
export const assistantMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Type a question first.')
    .max(2000, 'Please keep questions under 2,000 characters.'),
});

export interface CitationDto {
  ref: string;
  documentId: string;
  title: string;
  page: number | null;
}

export interface AssistantMessageDto {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: CitationDto[];
  safety: { emergency?: boolean; note?: string | null };
  status: 'complete' | 'error' | 'stopped';
  createdAt: string;
}

export interface ConversationDto {
  id: string;
  title: string;
  petId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const ASSISTANT_SUGGESTIONS = [
  'Explain my latest vet invoice in simple English',
  'Summarize the last vet visit',
  'What medications are listed in the prescription?',
  'What follow-up instructions were in the discharge summary?',
  'Show my pet’s vaccination history',
  'What was the last recorded weight?',
  'What questions should I ask my vet?',
  'Summarize the documents I uploaded this month',
] as const;

export interface AiUsageDto {
  plan: string;
  extractions: { used: number; limit: number };
  messages: { used: number; limit: number };
  storage: { usedBytes: number; limitBytes: number };
  resetsOn: string;
}
