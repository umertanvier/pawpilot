/**
 * Pet profiles, contacts and weights (Module 2). Shared by web, mobile and the API.
 */
import { z } from 'zod';

export const SPECIES = ['dog', 'cat'] as const;
export type Species = (typeof SPECIES)[number];
export const SPECIES_LABEL: Record<Species, string> = { dog: 'Dog', cat: 'Cat' };

export const SEXES = ['male', 'female', 'unknown'] as const;
export const SEX_LABEL: Record<(typeof SEXES)[number], string> = {
  male: 'Male',
  female: 'Female',
  unknown: 'Not sure',
};

export const NEUTER_STATUSES = ['spayed', 'neutered', 'intact', 'unknown'] as const;
export const NEUTER_LABEL: Record<(typeof NEUTER_STATUSES)[number], string> = {
  spayed: 'Spayed',
  neutered: 'Neutered',
  intact: 'Not spayed or neutered',
  unknown: 'Not sure',
};

export const CONTACT_KINDS = [
  'vet_clinic',
  'emergency_vet',
  'pharmacy',
  'groomer',
  'insurer',
  'emergency_person',
  'other',
] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export const CONTACT_KIND_LABEL: Record<ContactKind, string> = {
  vet_clinic: 'Veterinary clinic',
  emergency_vet: 'Emergency vet',
  pharmacy: 'Pharmacy',
  groomer: 'Groomer',
  insurer: 'Insurance company',
  emergency_person: 'Emergency contact',
  other: 'Other',
};

/** Suggestions only — owners can type any breed. */
export const DOG_BREEDS = [
  'Mixed breed',
  'Labrador Retriever',
  'Golden Retriever',
  'German Shepherd',
  'French Bulldog',
  'Bulldog',
  'Poodle',
  'Beagle',
  'Rottweiler',
  'Dachshund',
  'German Shorthaired Pointer',
  'Pembroke Welsh Corgi',
  'Australian Shepherd',
  'Yorkshire Terrier',
  'Cavalier King Charles Spaniel',
  'Doberman Pinscher',
  'Boxer',
  'Miniature Schnauzer',
  'Cane Corso',
  'Great Dane',
  'Shih Tzu',
  'Siberian Husky',
  'Bernese Mountain Dog',
  'Pomeranian',
  'Boston Terrier',
  'Havanese',
  'English Springer Spaniel',
  'Shetland Sheepdog',
  'Brittany',
  'Cocker Spaniel',
  'Border Collie',
  'Chihuahua',
  'Maltese',
  'Pit Bull Terrier',
  'Goldendoodle',
  'Labradoodle',
  'Bichon Frise',
  'Pug',
  'Basset Hound',
] as const;
export const CAT_BREEDS = [
  'Domestic Shorthair',
  'Domestic Medium Hair',
  'Domestic Longhair',
  'Ragdoll',
  'Maine Coon',
  'Persian',
  'Siamese',
  'British Shorthair',
  'Sphynx',
  'Bengal',
  'Abyssinian',
  'Scottish Fold',
  'Russian Blue',
  'Devon Rex',
  'Birman',
  'Norwegian Forest Cat',
  'Oriental Shorthair',
  'American Shorthair',
  'Exotic Shorthair',
  'Burmese',
  'Tonkinese',
  'Himalayan',
  'Siberian',
  'Savannah',
  'Cornish Rex',
  'Mixed breed',
] as const;

// ── Date helpers (calendar dates, no time zone) ─────────────────────────────
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
      new Date(`${s}T00:00:00Z`).toISOString().startsWith(s),
    'Please enter a real date.',
  );

/** Today as YYYY-MM-DD, allowing one day of slack for time zones ahead of UTC. */
export function latestAllowedDate(now = new Date()): string {
  return new Date(now.getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
}

const pastDate = isoDate.refine(
  (s) => s <= latestAllowedDate(),
  'This date can’t be in the future.',
);

const text = (max: number) =>
  z.string().trim().max(max, `Please keep this under ${max} characters.`);

/**
 * Optional-field semantics shared by create and update:
 *   undefined → "not provided" (update leaves the stored value alone)
 *   null / ''  → "clear it"
 */
const clearable = <T extends z.ZodType>(s: T) =>
  s.nullish().transform((v) => (v === undefined ? undefined : v === '' || v === null ? null : v));
const optionalText = (max: number) => clearable(text(max));

const tagList = z
  .array(text(80))
  .max(30, 'Please list 30 or fewer.')
  .optional()
  .transform((xs) =>
    xs === undefined ? undefined : Array.from(new Set(xs.map((x) => x.trim()).filter(Boolean))),
  );

export const estimatedAgeSchema = z.object({
  years: z.number().int().min(0).max(35),
  months: z.number().int().min(0).max(11),
});

const petFields = {
  name: text(60).min(1, 'Please enter your pet’s name.'),
  species: z.enum(SPECIES, 'Please choose dog or cat.'),
  breed: optionalText(80),
  dateOfBirth: clearable(pastDate),
  estimatedAge: clearable(estimatedAgeSchema),
  sex: z.enum(SEXES).optional(),
  neuterStatus: z.enum(NEUTER_STATUSES).optional(),
  color: optionalText(80),
  identifyingFeatures: optionalText(1000),
  microchipNumber: clearable(
    z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9 -]{0,32}$/, 'Microchip numbers use letters and digits only (up to 32).')
      .transform((v) => v.replace(/[\s-]/g, '')),
  ),
  adoptionDate: clearable(pastDate),
  allergies: tagList,
  sensitivities: tagList,
  medicalConditions: tagList,
  specialCareNotes: optionalText(4000),
  primaryVetId: clearable(z.uuid()),
  emergencyVetId: clearable(z.uuid()),
  insuranceProvider: optionalText(120),
  insurancePolicySummary: optionalText(1000),
  customNotes: optionalText(4000),
};

function petRules<
  T extends { dateOfBirth?: string | null; estimatedAge?: unknown; adoptionDate?: string | null },
>(v: T, ctx: z.RefinementCtx) {
  if (v.dateOfBirth && v.estimatedAge) {
    ctx.addIssue({
      code: 'custom',
      path: ['estimatedAge'],
      message: 'Enter a birth date or an estimated age, not both.',
    });
  }
  if (v.dateOfBirth && v.adoptionDate && v.adoptionDate < v.dateOfBirth) {
    ctx.addIssue({
      code: 'custom',
      path: ['adoptionDate'],
      message: 'The adoption date is before the birth date.',
    });
  }
}

export const weightValueSchema = z.object({
  weight: z
    .number('Please enter a weight.')
    .positive('Weight must be more than 0.')
    .max(399, 'Please check this weight.'),
  unit: z.enum(['lb', 'kg']),
});

export const petCreateSchema = z
  .object({ ...petFields, initialWeight: clearable(weightValueSchema) })
  .superRefine(petRules);
export type PetCreateInput = z.input<typeof petCreateSchema>;
export type PetCreate = z.output<typeof petCreateSchema>;

/** Updates: every field optional; a field that is present replaces the stored value. */
export const petUpdateSchema = z
  .object({ ...petFields, name: petFields.name.optional(), species: petFields.species.optional() })
  .superRefine(petRules);
export type PetUpdateInput = z.input<typeof petUpdateSchema>;

export const petDeleteSchema = z.object({
  confirmName: z.string().trim().min(1, 'Type the pet’s name to confirm.'),
});

export const weightInputSchema = weightValueSchema.extend({
  measuredOn: pastDate,
  notes: optionalText(500),
});
export type WeightInput = z.input<typeof weightInputSchema>;

export const contactInputSchema = z.object({
  kind: z.enum(CONTACT_KINDS),
  name: text(120).min(1, 'Please enter a name.'),
  organization: optionalText(120),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()./-]{7,25}$/, 'Please enter a valid phone number.')
    .nullish()
    .or(z.literal('').transform(() => null))
    .transform((v) => v ?? null),
  afterHoursPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()./-]{7,25}$/, 'Please enter a valid phone number.')
    .nullish()
    .or(z.literal('').transform(() => null))
    .transform((v) => v ?? null),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email('Please enter a valid email address.'))
    .nullish()
    .or(z.literal('').transform(() => null))
    .transform((v) => v ?? null),
  website: z
    .string()
    .trim()
    .regex(/^https?:\/\/\S+$/i, 'Websites start with http:// or https://')
    .max(300)
    .nullish()
    .or(z.literal('').transform(() => null))
    .transform((v) => v ?? null),
  address: optionalText(300),
  notes: optionalText(2000),
});
export type ContactInput = z.input<typeof contactInputSchema>;

// ── Response shapes ─────────────────────────────────────────────────────────
export interface ContactDto {
  id: string;
  kind: ContactKind;
  name: string;
  organization: string | null;
  phone: string | null;
  afterHoursPhone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  notes: string | null;
}

export interface WeightDto {
  id: string;
  measuredOn: string;
  weight: number;
  unit: 'lb' | 'kg';
  notes: string | null;
  provenance: 'owner_entered' | 'document_confirmed' | 'ai_unconfirmed' | 'system';
}

export interface PetPermissionsDto {
  viewHealth: boolean;
  editRecords: boolean;
  viewInsurance: boolean;
  viewExpenses: boolean;
  manageExpenses: boolean;
  viewDocuments: boolean;
  manageDocuments: boolean;
  /** Log doses and mark care tasks done. */
  completeTasks: boolean;
  delete: boolean;
}

export interface PetDto {
  id: string;
  householdId: string;
  name: string;
  species: Species;
  breed: string | null;
  dateOfBirth: string | null;
  estimatedBirthMonth: string | null;
  ageIsEstimated: boolean;
  sex: (typeof SEXES)[number];
  neuterStatus: (typeof NEUTER_STATUSES)[number];
  color: string | null;
  identifyingFeatures: string | null;
  microchipNumber: string | null;
  adoptionDate: string | null;
  hasPhoto: boolean;
  photoVersion: string | null;
  /** Present only with health permission. */
  allergies?: string[];
  sensitivities?: string[];
  medicalConditions?: string[];
  specialCareNotes?: string | null;
  latestWeight?: WeightDto | null;
  /** Present only with insurance permission. */
  insuranceProvider?: string | null;
  insurancePolicySummary?: string | null;
  customNotes: string | null;
  primaryVet: ContactDto | null;
  emergencyVet: ContactDto | null;
  archivedAt: string | null;
  updatedAt: string;
  permissions: PetPermissionsDto;
}

// ── Display helpers ─────────────────────────────────────────────────────────
/** Birth month to store for an estimated age, relative to `today` (YYYY-MM-DD). */
export function estimatedBirthMonth(age: { years: number; months: number }, today: string): string {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) - (age.years * 12 + age.months);
  const yy = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return `${yy}-${String(mm).padStart(2, '0')}-01`;
}

/** Human age like "3 years", "1 year, 4 months", "7 weeks". `about` prefix when estimated. */
export function formatAge(
  pet: Pick<PetDto, 'dateOfBirth' | 'estimatedBirthMonth' | 'ageIsEstimated'>,
  today: string,
): string | null {
  const from = pet.dateOfBirth ?? pet.estimatedBirthMonth;
  if (!from) return null;
  const [fy, fm, fd] = from.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  let months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
  if (months < 0) months = 0;
  const prefix = pet.ageIsEstimated ? 'About ' : '';
  if (months < 2 && !pet.ageIsEstimated) {
    const days = Math.max(
      0,
      Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000),
    );
    const weeks = Math.floor(days / 7);
    return weeks >= 1
      ? `${weeks} week${weeks === 1 ? '' : 's'}`
      : `${days} day${days === 1 ? '' : 's'}`;
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${prefix}${m} month${m === 1 ? '' : 's'}`;
  if (m === 0 || y >= 3) return `${prefix}${y} year${y === 1 ? '' : 's'}`;
  return `${prefix}${y} year${y === 1 ? '' : 's'}, ${m} month${m === 1 ? '' : 's'}`;
}

export function convertWeight(value: number, from: 'lb' | 'kg', to: 'lb' | 'kg'): number {
  if (from === to) return value;
  const v = from === 'lb' ? value * 0.45359237 : value / 0.45359237;
  return Math.round(v * 10) / 10;
}

export function formatWeight(
  w: Pick<WeightDto, 'weight' | 'unit'>,
  preferred: 'lb' | 'kg',
): string {
  return `${convertWeight(w.weight, w.unit, preferred)} ${preferred}`;
}

/** Today's date in a time zone, as YYYY-MM-DD. */
export function todayIn(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function formatDateUS(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
