import { z } from 'zod';
import { isIsoDate } from './schedule';

/**
 * Phase 7 — reports and sharing (Vet Visit Prep, Health Passport, Emergency Pet Card, Lost Pet
 * pack), life-stage checklists and smart search. Everything here is shared by the website, the
 * phone app and the server.
 */

const isoDate = z.string().refine(isIsoDate, 'Use the date picker.');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

// ── Common report shape (also used by share links, PDFs and the public page) ─────────────────
export const REPORT_KINDS = [
  'vet_visit_prep',
  'health_passport',
  'emergency_card',
  'lost_pet_pack',
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_KIND_LABEL: Record<ReportKind | 'handover_report', string> = {
  vet_visit_prep: 'Vet visit summary',
  health_passport: 'Pet Health Passport',
  emergency_card: 'Emergency Pet Card',
  lost_pet_pack: 'Lost pet information',
  handover_report: 'Handover report',
};

export interface ReportSection {
  key: string;
  label: string;
  text: string | null;
  items: string[];
}
export interface ReportDocumentRef {
  id: string;
  title: string;
  date: string | null;
  mimeType: string;
}
/** What a report looks like everywhere it is shown: preview, PDF, public share page. */
export interface ReportContent {
  kind: ReportKind;
  title: string;
  subtitle: string | null;
  generatedAt: string;
  /** The household's time zone, for showing the dates above. */
  timezone?: string;
  /** For the emergency card: when its information last changed. */
  lastUpdated: string | null;
  /** A small JPEG of the pet as a data URL, so a frozen copy never depends on private storage. */
  photo: string | null;
  notice: string | null;
  sections: ReportSection[];
  documents: ReportDocumentRef[];
}

export const REPORT_NOTICE = {
  vet_visit_prep:
    'Prepared by the owner with PawPilot to help the visit. It is not a medical record and doesn’t replace your veterinarian’s own records.',
  health_passport:
    'Information entered and confirmed by the owner in PawPilot. Check with the pet’s veterinarian for official records.',
  emergency_card:
    'For information only. In an emergency, call a veterinarian or an emergency animal hospital right away.',
  lost_pet_pack:
    'PawPilot doesn’t track pets’ locations. If you’ve found this pet, please contact the owner using the details here.',
} as const;

// ── Vet Visit Prep (M13) ─────────────────────────────────────────────────────────────────────
export const PREP_SECTIONS = [
  'profile',
  'history',
  'medications',
  'allergies',
  'records',
  'visits',
  'observations',
  'questions',
  'documents',
  'weight',
] as const;
export type PrepSection = (typeof PREP_SECTIONS)[number];
export const PREP_SECTION_LABEL: Record<PrepSection, string> = {
  profile: 'Pet profile',
  history: 'Medical history',
  medications: 'Current medications',
  allergies: 'Allergies and sensitivities',
  records: 'Recent vet records',
  visits: 'Previous visits',
  observations: 'What I’ve noticed',
  questions: 'Questions for the vet',
  documents: 'Documents to bring or show',
  weight: 'Recent weight',
};
const prepSectionState = z.object({
  included: z.boolean(),
  /** Your own words, shown at the top of the section. */
  text: optText(4000),
  /** Items you removed from this section (matched by their text). */
  removed: z.array(z.string().max(500)).max(200).default([]),
});
export const prepQuestionSchema = z.object({
  id: z.string().min(1).max(40),
  text: z.string().trim().min(2, 'Write the question.').max(400),
});
export const prepCreateSchema = z.object({
  petId: z.uuid('Choose a pet.'),
  appointmentId: z.uuid().nullish(),
  title: optText(120),
});
export const prepUpdateSchema = z.object({
  title: optText(120),
  appointmentId: z.uuid().nullish(),
  sections: z.partialRecord(z.enum(PREP_SECTIONS), prepSectionState).optional(),
  observations: optText(4000),
  questions: z.array(prepQuestionSchema).max(40).optional(),
  documentIds: z.array(z.uuid()).max(30).optional(),
});
export interface PrepDto {
  id: string;
  petId: string;
  petName: string;
  appointmentId: string | null;
  appointmentLabel: string | null;
  title: string;
  sections: Record<PrepSection, { included: boolean; text: string | null; removed: string[] }>;
  observations: string | null;
  questions: { id: string; text: string }[];
  documentIds: string[];
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}
export const DEFAULT_PREP_SECTIONS = (): PrepDto['sections'] =>
  Object.fromEntries(
    PREP_SECTIONS.map((k) => [k, { included: true, text: null, removed: [] as string[] }]),
  ) as PrepDto['sections'];

// ── Pet Health Passport (M14) ────────────────────────────────────────────────────────────────
export const PASSPORT_SECTIONS = [
  'profile',
  'contacts',
  'vet',
  'allergies',
  'medications',
  'vaccinations',
  'health',
  'documents',
] as const;
export type PassportSection = (typeof PASSPORT_SECTIONS)[number];
export const PASSPORT_SECTION_LABEL: Record<PassportSection, string> = {
  profile: 'Profile',
  contacts: 'Emergency contacts',
  vet: 'Veterinary clinic',
  allergies: 'Allergies and sensitivities',
  medications: 'Current medications',
  vaccinations: 'Vaccination records',
  health: 'Important health information',
  documents: 'Supporting documents',
};
export const passportUpdateSchema = z.object({
  sections: z.array(z.enum(PASSPORT_SECTIONS)).max(PASSPORT_SECTIONS.length).optional(),
  documentIds: z.array(z.uuid()).max(30).optional(),
  notes: optText(2000),
});
export interface PassportDto {
  petId: string;
  petName: string;
  sections: PassportSection[];
  documentIds: string[];
  notes: string | null;
  canEdit: boolean;
  canShare: boolean;
  shareLinks: ShareLinkSummary[];
  updatedAt: string | null;
}

// ── Emergency Pet Card (M15) ─────────────────────────────────────────────────────────────────
export const emergencyPersonSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(80),
  phone: z.string().trim().min(7, 'Enter a phone number.').max(30),
  relation: optText(40),
});
export const cardUpdateSchema = z.object({
  emergencyContacts: z.array(emergencyPersonSchema).max(4).optional(),
  showOwnerPhone: z.boolean().optional(),
  includeMedications: z.boolean().optional(),
  includeAllergies: z.boolean().optional(),
  importantNotes: optText(600),
});
export interface CardDto {
  petId: string;
  petName: string;
  emergencyContacts: { name: string; phone: string; relation: string | null }[];
  showOwnerPhone: boolean;
  includeMedications: boolean;
  includeAllergies: boolean;
  importantNotes: string | null;
  ownerPhoneOnFile: boolean;
  canEdit: boolean;
  content: ReportContent;
}

// ── Lost Pet information pack (M23) ──────────────────────────────────────────────────────────
export const lostPackUpdateSchema = z.object({
  identifyingInfo: optText(1000),
  lastSeen: optText(300),
  showMicrochip: z.boolean().optional(),
  showOwnerPhone: z.boolean().optional(),
  showOwnerEmail: z.boolean().optional(),
  showEmergencyContacts: z.boolean().optional(),
  extraContact: optText(120),
});
export interface LostPackDto {
  petId: string;
  petName: string;
  identifyingInfo: string | null;
  lastSeen: string | null;
  showMicrochip: boolean;
  showOwnerPhone: boolean;
  showOwnerEmail: boolean;
  showEmergencyContacts: boolean;
  extraContact: string | null;
  canEdit: boolean;
  canShare: boolean;
  shareLinks: ShareLinkSummary[];
  content: ReportContent;
}

// ── Share links for reports ─────────────────────────────────────────────────────────────────
export interface ShareLinkSummary {
  id: string;
  expiresAt: string;
  revokedAt: string | null;
  hasPasscode: boolean;
  allowDownloads: boolean;
  documentCount: number;
  accessCount: number;
  lastAccessedAt: string | null;
  createdAt: string;
}
export const reportShareSchema = z.object({
  expiresInDays: z.coerce.number().int().min(1).max(90).default(14),
  passcode: z.string().min(4, 'Use at least 4 characters.').max(32).nullable().default(null),
  allowDownloads: z.boolean().default(true),
});

// ── Life-stage checklists (M20) ──────────────────────────────────────────────────────────────
export const LIFE_STAGES = [
  'puppy',
  'adult_dog',
  'senior_dog',
  'kitten',
  'adult_cat',
  'senior_cat',
] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];
export const LIFE_STAGE_LABEL: Record<LifeStage, string> = {
  puppy: 'Puppy',
  adult_dog: 'Adult dog',
  senior_dog: 'Senior dog',
  kitten: 'Kitten',
  adult_cat: 'Adult cat',
  senior_cat: 'Senior cat',
};
export const LIFE_STAGE_SPECIES: Record<LifeStage, 'dog' | 'cat'> = {
  puppy: 'dog',
  adult_dog: 'dog',
  senior_dog: 'dog',
  kitten: 'cat',
  adult_cat: 'cat',
  senior_cat: 'cat',
};
/** Shown at the top of every checklist (M20-07, M20-13). */
export const CHECKLIST_NOTICE =
  'General organizing ideas, not medical advice. Your veterinarian decides what your pet needs and when — this list never sets vaccine or treatment schedules.';
export const CHECKLIST_VERSION = 1;

interface TemplateItem {
  key: string;
  title: string;
  description: string;
  category: 'vet' | 'home' | 'records' | 'daily' | 'safety';
}
/**
 * Templates are organizing prompts: who to call, what to keep on file, what to ask. They never
 * say which vaccines, doses or tests a pet needs (those belong to the veterinarian).
 */
export const CHECKLIST_TEMPLATES: Record<LifeStage, TemplateItem[]> = {
  puppy: [
    {
      key: 'vet',
      title: 'Choose a veterinarian and book a first visit',
      description: 'Add the clinic to Vets and contacts so it’s on hand.',
      category: 'vet',
    },
    {
      key: 'vaccine-plan',
      title: 'Ask your vet which vaccines your puppy needs and when',
      description:
        'Record each one in PawPilot as it’s given so reminders follow your vet’s dates.',
      category: 'vet',
    },
    {
      key: 'parasites',
      title: 'Ask about parasite prevention',
      description: 'Your vet will recommend what’s right for where you live.',
      category: 'vet',
    },
    {
      key: 'records',
      title: 'Upload papers from the breeder or shelter',
      description: 'Adoption papers, earlier vaccine records, microchip paperwork.',
      category: 'records',
    },
    {
      key: 'microchip',
      title: 'Check the microchip is registered to you',
      description: 'Add the number to your pet’s profile.',
      category: 'safety',
    },
    {
      key: 'id-tag',
      title: 'Get a collar and ID tag with your phone number',
      description: 'Check local licensing rules too.',
      category: 'safety',
    },
    {
      key: 'puppy-proof',
      title: 'Puppy-proof your home',
      description:
        'Cords, cleaning products, medicines, small objects, toxic plants and foods out of reach.',
      category: 'home',
    },
    {
      key: 'food',
      title: 'Ask your vet about food and how much to feed',
      description: 'Set up feeding as a care task so everyone in the house knows.',
      category: 'daily',
    },
    {
      key: 'training',
      title: 'Plan training and socialization',
      description: 'Ask your vet when it’s safe to start group classes.',
      category: 'daily',
    },
    {
      key: 'spay-neuter',
      title: 'Ask your vet about spaying or neutering and timing',
      description: 'The right time differs between dogs.',
      category: 'vet',
    },
    {
      key: 'insurance',
      title: 'Decide whether you want pet insurance',
      description: 'Policies are often easier to start while a pet is young and healthy.',
      category: 'records',
    },
    {
      key: 'emergency',
      title: 'Find your nearest emergency animal hospital',
      description: 'Add it as your emergency vet and set up the Emergency Pet Card.',
      category: 'safety',
    },
  ],
  adult_dog: [
    {
      key: 'checkup',
      title: 'Ask your vet how often your dog should have a check-up',
      description: 'Then add the visits to your calendar.',
      category: 'vet',
    },
    {
      key: 'vaccines',
      title: 'Keep vaccination records up to date in PawPilot',
      description: 'Upload certificates as you get them.',
      category: 'records',
    },
    {
      key: 'dental',
      title: 'Ask your vet about dental care at home',
      description: 'Brushing, chews and when a cleaning is worth discussing.',
      category: 'vet',
    },
    {
      key: 'weight',
      title: 'Log your dog’s weight now and then',
      description: 'Bring the history to vet visits.',
      category: 'records',
    },
    {
      key: 'parasites',
      title: 'Keep parasite prevention on schedule',
      description: 'Set reminders for the products your vet recommends.',
      category: 'vet',
    },
    {
      key: 'id',
      title: 'Check the ID tag and microchip details are current',
      description: 'Especially after moving or changing numbers.',
      category: 'safety',
    },
    {
      key: 'exercise',
      title: 'Plan daily exercise and play',
      description: 'Share walks with your household as care tasks.',
      category: 'daily',
    },
    {
      key: 'emergency-card',
      title: 'Set up the Emergency Pet Card',
      description: 'So a sitter or neighbor has what they need.',
      category: 'safety',
    },
    {
      key: 'budget',
      title: 'Set aside money for unexpected vet bills',
      description: 'The Pet Wallet forecast can help you plan.',
      category: 'records',
    },
    {
      key: 'sitter',
      title: 'Write instructions for a sitter',
      description: 'Feeding, walks, medications and who to call.',
      category: 'home',
    },
  ],
  senior_dog: [
    {
      key: 'checkup',
      title: 'Ask your vet how often senior check-ups should be',
      description: 'Older dogs are often seen more often.',
      category: 'vet',
    },
    {
      key: 'changes',
      title: 'Keep notes on changes you notice',
      description: 'Appetite, thirst, mobility, sleep, behavior — bring them to visits.',
      category: 'records',
    },
    {
      key: 'weight',
      title: 'Track weight regularly',
      description: 'Small changes are easier to spot over time.',
      category: 'records',
    },
    {
      key: 'meds',
      title: 'Keep the medication list current',
      description: 'Set refill reminders so nothing runs out.',
      category: 'vet',
    },
    {
      key: 'mobility',
      title: 'Make the home easier to get around',
      description: 'Rugs on slippery floors, ramps or steps, a comfortable bed.',
      category: 'home',
    },
    {
      key: 'dental',
      title: 'Ask your vet about dental health',
      description: 'Mouth pain can be easy to miss.',
      category: 'vet',
    },
    {
      key: 'pain',
      title: 'Ask your vet how to recognize pain',
      description: 'And what to do if you notice it.',
      category: 'vet',
    },
    {
      key: 'emergency',
      title: 'Keep emergency contacts and the Emergency Pet Card current',
      description: 'Including your nearest emergency hospital.',
      category: 'safety',
    },
    {
      key: 'budget',
      title: 'Plan for higher care costs',
      description: 'Use the forecast in the Pet Wallet.',
      category: 'records',
    },
    {
      key: 'quality',
      title: 'Talk with your vet about quality of life',
      description: 'What to watch for and how to keep your dog comfortable.',
      category: 'vet',
    },
  ],
  kitten: [
    {
      key: 'vet',
      title: 'Choose a veterinarian and book a first visit',
      description: 'Add the clinic to Vets and contacts.',
      category: 'vet',
    },
    {
      key: 'vaccine-plan',
      title: 'Ask your vet which vaccines your kitten needs and when',
      description: 'Record each one in PawPilot as it’s given.',
      category: 'vet',
    },
    {
      key: 'parasites',
      title: 'Ask about parasite prevention and testing',
      description: 'Your vet will recommend what’s right.',
      category: 'vet',
    },
    {
      key: 'records',
      title: 'Upload papers from the breeder or shelter',
      description: 'Adoption papers, earlier records, microchip paperwork.',
      category: 'records',
    },
    {
      key: 'microchip',
      title: 'Check the microchip is registered to you',
      description: 'Add the number to the profile.',
      category: 'safety',
    },
    {
      key: 'litter',
      title: 'Set up litter boxes',
      description: 'Make litter scooping a shared care task.',
      category: 'daily',
    },
    {
      key: 'kitten-proof',
      title: 'Kitten-proof your home',
      description: 'Cords, strings, small objects, toxic plants, open windows.',
      category: 'home',
    },
    {
      key: 'food',
      title: 'Ask your vet about food and how much to feed',
      description: 'Set up feeding as a care task.',
      category: 'daily',
    },
    {
      key: 'scratching',
      title: 'Provide scratching posts and play',
      description: 'Daily play helps kittens settle.',
      category: 'daily',
    },
    {
      key: 'spay-neuter',
      title: 'Ask your vet about spaying or neutering and timing',
      description: 'Plan it together with your vet.',
      category: 'vet',
    },
    {
      key: 'carrier',
      title: 'Get a carrier and get your kitten used to it',
      description: 'Vet visits are easier for everyone.',
      category: 'home',
    },
    {
      key: 'emergency',
      title: 'Find your nearest emergency animal hospital',
      description: 'Add it and set up the Emergency Pet Card.',
      category: 'safety',
    },
  ],
  adult_cat: [
    {
      key: 'checkup',
      title: 'Ask your vet how often your cat should have a check-up',
      description: 'Then add visits to your calendar.',
      category: 'vet',
    },
    {
      key: 'vaccines',
      title: 'Keep vaccination records up to date in PawPilot',
      description: 'Upload certificates as you get them.',
      category: 'records',
    },
    {
      key: 'dental',
      title: 'Ask your vet about dental care',
      description: 'Cats hide mouth pain well.',
      category: 'vet',
    },
    {
      key: 'weight',
      title: 'Log your cat’s weight now and then',
      description: 'Bring the history to vet visits.',
      category: 'records',
    },
    {
      key: 'litter',
      title: 'Keep litter boxes clean and note changes',
      description: 'Changes in litter habits are worth mentioning to your vet.',
      category: 'daily',
    },
    {
      key: 'enrichment',
      title: 'Plan play and enrichment',
      description: 'Climbing, scratching and daily play.',
      category: 'daily',
    },
    {
      key: 'id',
      title: 'Check the microchip details are current',
      description: 'Indoor cats can slip out too.',
      category: 'safety',
    },
    {
      key: 'emergency-card',
      title: 'Set up the Emergency Pet Card',
      description: 'So a sitter has what they need.',
      category: 'safety',
    },
    {
      key: 'budget',
      title: 'Set aside money for unexpected vet bills',
      description: 'The Pet Wallet forecast can help.',
      category: 'records',
    },
    {
      key: 'sitter',
      title: 'Write instructions for a sitter',
      description: 'Feeding, litter, medications and who to call.',
      category: 'home',
    },
  ],
  senior_cat: [
    {
      key: 'checkup',
      title: 'Ask your vet how often senior check-ups should be',
      description: 'Older cats are often seen more often.',
      category: 'vet',
    },
    {
      key: 'changes',
      title: 'Keep notes on changes you notice',
      description: 'Appetite, thirst, litter habits, grooming, sleep — bring them to visits.',
      category: 'records',
    },
    {
      key: 'weight',
      title: 'Track weight regularly',
      description: 'Small changes are easier to spot over time.',
      category: 'records',
    },
    {
      key: 'meds',
      title: 'Keep the medication list current',
      description: 'Set refill reminders so nothing runs out.',
      category: 'vet',
    },
    {
      key: 'access',
      title: 'Make favorite spots easy to reach',
      description: 'Steps to beds and windows, low-sided litter boxes.',
      category: 'home',
    },
    {
      key: 'dental',
      title: 'Ask your vet about dental health',
      description: 'Mouth pain can be hard to spot.',
      category: 'vet',
    },
    {
      key: 'water',
      title: 'Make fresh water easy to find',
      description: 'And mention changes in drinking to your vet.',
      category: 'daily',
    },
    {
      key: 'emergency',
      title: 'Keep emergency contacts and the Emergency Pet Card current',
      description: 'Including your nearest emergency hospital.',
      category: 'safety',
    },
    {
      key: 'budget',
      title: 'Plan for higher care costs',
      description: 'Use the forecast in the Pet Wallet.',
      category: 'records',
    },
    {
      key: 'quality',
      title: 'Talk with your vet about quality of life',
      description: 'What to watch for and how to keep your cat comfortable.',
      category: 'vet',
    },
  ],
};

export const checklistCreateSchema = z.object({ lifeStage: z.enum(LIFE_STAGES) });
export const checklistItemUpdateSchema = z.object({
  completed: z.boolean().optional(),
  hidden: z.boolean().optional(),
  note: optText(1000),
});
export const checklistReminderSchema = z.object({
  date: isoDate,
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default('09:00'),
  remove: z.boolean().default(false),
});
export const checklistCustomItemSchema = z.object({
  title: z.string().trim().min(1, 'Describe the item.').max(160),
  description: optText(500),
});
export interface ChecklistItemDto {
  id: string;
  title: string;
  description: string | null;
  category: string;
  custom: boolean;
  completedAt: string | null;
  completedByName: string | null;
  hidden: boolean;
  note: string | null;
  reminderDate: string | null;
}
export interface ChecklistDto {
  id: string;
  petId: string;
  petName: string;
  lifeStage: LifeStage;
  label: string;
  items: ChecklistItemDto[];
  progress: { done: number; total: number; hidden: number };
  canEdit: boolean;
  createdAt: string;
}
/** Which checklist fits a pet best (owner can pick another). */
export function suggestLifeStage(species: string, ageMonths: number | null): LifeStage | null {
  if (species !== 'dog' && species !== 'cat') return null;
  if (ageMonths === null) return species === 'dog' ? 'adult_dog' : 'adult_cat';
  if (ageMonths < 12) return species === 'dog' ? 'puppy' : 'kitten';
  if (ageMonths >= (species === 'dog' ? 96 : 120))
    return species === 'dog' ? 'senior_dog' : 'senior_cat';
  return species === 'dog' ? 'adult_dog' : 'adult_cat';
}

// ── Smart search (M21) ───────────────────────────────────────────────────────────────────────
export const SEARCH_TYPES = [
  'pet',
  'document',
  'health_record',
  'medication',
  'vaccination',
  'appointment',
  'expense',
  'claim',
  'task',
  'note',
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];
export const SEARCH_TYPE_LABEL: Record<SearchType, string> = {
  pet: 'Pets',
  document: 'Documents',
  health_record: 'Health records',
  medication: 'Medications',
  vaccination: 'Vaccinations',
  appointment: 'Appointments',
  expense: 'Expenses',
  claim: 'Insurance claims',
  task: 'Care tasks',
  note: 'Notes',
};
export const searchQuerySchema = z.object({
  q: z.string().trim().max(200).default(''),
  petId: z.uuid().optional(),
  types: z
    .string()
    .optional()
    .transform((s) =>
      s
        ? s
            .split(',')
            .filter((t): t is SearchType => (SEARCH_TYPES as readonly string[]).includes(t))
        : undefined,
    ),
  from: isoDate.optional(),
  to: isoDate.optional(),
  documentType: z.string().max(40).optional(),
  /** Understand everyday wording ("the invoice from my last vet visit"). */
  natural: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});
export interface SearchResultDto {
  type: SearchType;
  id: string;
  title: string;
  snippet: string | null;
  petId: string | null;
  petName: string | null;
  date: string | null;
  link: string;
}
export interface InterpretedQuery {
  keywords: string;
  petIds: string[];
  types: SearchType[] | null;
  documentType: string | null;
  from: string | null;
  to: string | null;
  /** "my last visit": only the newest match. */
  latestOnly: boolean;
  /** Plain-English description of how the search was understood. */
  explanation: string[];
}
export interface SearchResponseDto {
  results: SearchResultDto[];
  interpreted: InterpretedQuery | null;
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const DOC_WORDS: [RegExp, string, string][] = [
  [/\b(invoices?|bills?|receipts?)\b/, 'vet_invoice', 'invoices'],
  [/\bestimates?\b/, 'vet_estimate', 'estimates'],
  [/\b(lab|blood ?work|blood tests?)\b/, 'lab_report', 'lab reports'],
  [
    /\b(vaccine|vaccination|rabies) (certificates?|records?)\b/,
    'vaccination_certificate',
    'vaccination certificates',
  ],
  [/\bprescriptions?\b/, 'prescription', 'prescriptions'],
  [/\bdischarge\b/, 'discharge_summary', 'discharge summaries'],
  [/\binsurance\b/, 'insurance_policy_document', 'insurance documents'],
];
const TYPE_WORDS: [RegExp, SearchType, string][] = [
  [/\b(documents?|papers?|files?|uploads?|uploaded)\b/, 'document', 'documents'],
  [/\b(medications?|meds|medicines?|pills?)\b/, 'medication', 'medications'],
  [/\b(vaccinations?|vaccines?|shots?)\b/, 'vaccination', 'vaccinations'],
  [/\b(appointments?)\b/, 'appointment', 'appointments'],
  [/\b(expenses?|spending|spent|costs?)\b/, 'expense', 'expenses'],
  [/\b(claims?)\b/, 'claim', 'insurance claims'],
  [/\b(tasks?|chores?)\b/, 'task', 'care tasks'],
  [/\b(notes?)\b/, 'note', 'notes'],
];
const STOP = new Set(
  'a an and the my our of for from in on at to with all show find me please what when where which is are was were did do i we last latest recent most uploaded upload get list any this that dog cat dogs cats pet pets visit visits veterinary vet vets'.split(
    ' ',
  ),
);

/**
 * Turns everyday wording into search filters without AI: pet names ("Biscuit's"), species
 * ("my cat"), months ("in September" — the most recent one), document kinds ("invoice") and
 * "last/latest". Returns null when nothing beyond keywords was recognized.
 */
export function interpretQuery(
  raw: string,
  ctx: { pets: { id: string; name: string; species: string }[]; today: string },
): InterpretedQuery | null {
  const text = raw
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/[?.!,]/g, ' ');
  const explanation: string[] = [];
  let petIds: string[] = [];
  for (const p of ctx.pets) {
    const n = p.name.toLowerCase();
    if (new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text))
      petIds.push(p.id);
  }
  const consumedNames = petIds.length > 0;
  if (!petIds.length) {
    const species = /\b(cats?|kitten)\b/.test(text)
      ? 'cat'
      : /\b(dogs?|puppy)\b/.test(text)
        ? 'dog'
        : null;
    if (species) {
      petIds = ctx.pets.filter((p) => p.species === species).map((p) => p.id);
      if (petIds.length) explanation.push(`For your ${species}${petIds.length > 1 ? 's' : ''}`);
    }
  }
  if (consumedNames)
    explanation.push(
      `For ${ctx.pets
        .filter((p) => petIds.includes(p.id))
        .map((p) => p.name)
        .join(' and ')}`,
    );
  let documentType: string | null = null;
  for (const [re, t, label] of DOC_WORDS)
    if (re.test(text)) {
      documentType = t;
      explanation.push(`Kind of document: ${label}`);
      break;
    }
  let types: SearchType[] | null = null;
  if (documentType) types = ['document'];
  else
    for (const [re, t, label] of TYPE_WORDS)
      if (re.test(text)) {
        types = [t];
        explanation.push(`Only ${label}`);
        break;
      }
  let from: string | null = null;
  let to: string | null = null;
  const [ty, tm] = ctx.today.split('-').map(Number) as [number, number];
  const monthIdx = MONTHS.findIndex((m) => new RegExp(`\\b${m}\\b`).test(text));
  if (monthIdx >= 0) {
    const yMatch = text.match(/\b(20\d{2})\b/);
    const year = yMatch ? Number(yMatch[1]) : monthIdx + 1 > tm ? ty - 1 : ty;
    const last = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
    from = `${year}-${String(monthIdx + 1).padStart(2, '0')}-01`;
    to = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${last}`;
    explanation.push(
      `In ${MONTHS[monthIdx]![0]!.toUpperCase()}${MONTHS[monthIdx]!.slice(1)} ${year}`,
    );
  } else if (/\bthis year\b/.test(text)) {
    from = `${ty}-01-01`;
    to = ctx.today;
    explanation.push(`This year`);
  } else if (/\blast year\b/.test(text)) {
    from = `${ty - 1}-01-01`;
    to = `${ty - 1}-12-31`;
    explanation.push(`Last year`);
  }
  const latestOnly = /\b(last|latest|most recent)\b/.test(text) && !/\blast year\b/.test(text);
  if (latestOnly) explanation.push('Only the most recent one');
  if (/\bvet(erinary)? visit/.test(text) && !types) {
    types = ['health_record', 'appointment', 'document'];
    explanation.push('Vet visits');
  }
  const petWords = new Set(ctx.pets.flatMap((p) => p.name.toLowerCase().split(/\s+/)));
  const allRecognized = [...DOC_WORDS.map((d) => d[0]), ...TYPE_WORDS.map((t) => t[0])];
  const keywords = text
    .split(/\s+/)
    .filter(
      (w) => w && !STOP.has(w) && !petWords.has(w) && !MONTHS.includes(w) && !/^20\d{2}$/.test(w),
    )
    .filter((w) => !allRecognized.some((re) => re.test(w)))
    .join(' ');
  if (!explanation.length) return null;
  return { keywords, petIds, types, documentType, from, to, latestOnly, explanation };
}

// ── Data export (M26-25) ─────────────────────────────────────────────────────────────────────
export const exportRequestSchema = z.object({
  includeDocuments: z.boolean().default(true),
});

// ── Help center ──────────────────────────────────────────────────────────────────────────────
export interface HelpArticle {
  slug: string;
  title: string;
  summary: string;
  sections: { heading: string; body: string }[];
}
export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: 'getting-started',
    title: 'Getting started with PawPilot',
    summary: 'Create your household, add your pets and bring in their records.',
    sections: [
      {
        heading: 'Your household',
        body: 'A household is the home your pets live in. You’re its owner: you decide who else can see and help, and which plan it’s on. Everyone you invite joins your household.',
      },
      {
        heading: 'Add your pets',
        body: 'Go to My Pets → Add pet. Only a name and species are needed; add more whenever you like. A photo helps on the Emergency Pet Card and the Lost Pet information pack.',
      },
      {
        heading: 'Bring in records',
        body: 'Upload vet paperwork in the Care Inbox. PawPilot can read it for you, but nothing is saved to your pet’s records until you check it and press Confirm.',
      },
    ],
  },
  {
    slug: 'documents-and-ai',
    title: 'Documents and reading them with AI',
    summary: 'How the Care Inbox reads paperwork, and what stays in your control.',
    sections: [
      {
        heading: 'What gets read',
        body: 'If you turn on AI reading (Settings → Privacy), PawPilot sends the document to an AI service to pull out dates, medications, vaccines and costs. You can turn it off at any time; uploading still works.',
      },
      {
        heading: 'You confirm everything',
        body: 'The reading appears as suggestions next to the document, with the exact words it came from. Correct or reject anything, then confirm. Only confirmed details become records.',
      },
      {
        heading: 'The Assistant',
        body: 'The Assistant answers questions about your own documents and shows where each answer came from. It doesn’t diagnose or give medical advice.',
      },
    ],
  },
  {
    slug: 'reminders',
    title: 'Reminders, medications and the calendar',
    summary: 'Set up doses, appointments and care reminders that arrive on time.',
    sections: [
      {
        heading: 'Medication reminders',
        body: 'Add a medication with its schedule as your vet wrote it. You’ll get a reminder at each dose time and can mark it Given or Skipped. Missed doses show as “Not logged”.',
      },
      {
        heading: 'Quiet hours and time zones',
        body: 'Reminders follow your household’s time zone, including daylight-saving changes. Quiet hours hold non-urgent reminders until the morning.',
      },
      {
        heading: 'Your calendar app',
        body: 'Settings → Notifications gives you a private calendar link that shows PawPilot appointments in Google, Apple or Outlook calendars.',
      },
    ],
  },
  {
    slug: 'family-and-sitters',
    title: 'Family, caregivers and pet sitters',
    summary: 'Share care with others and decide exactly what each person sees.',
    sections: [
      {
        heading: 'Inviting people',
        body: 'Family & Caregivers → Invite someone. Choose their role and which pets they help with. Invitations work only for the email address you invited.',
      },
      {
        heading: 'Permissions per pet',
        body: 'For each person and each pet you can choose whether they see health details, documents, expenses or insurance, and whether they can log care.',
      },
      {
        heading: 'Sitter Mode',
        body: 'A sitter sees only the pets, instructions and tasks you chose, and only between the dates you set. You can end access at any time.',
      },
    ],
  },
  {
    slug: 'money',
    title: 'Pet Wallet and Vet Bill Rescue',
    summary: 'Track costs, organize insurance claims, and get help with big vet bills.',
    sections: [
      {
        heading: 'Expenses',
        body: 'Record what you pay, or add costs straight from invoices you confirmed. Estimated costs are kept separate and never count as spent.',
      },
      {
        heading: 'Insurance claims',
        body: 'The Claim Pack puts your invoice, records and prescriptions into one PDF for you to send. PawPilot never submits claims and can’t say what your insurer will cover.',
      },
      {
        heading: 'Vet Bill Rescue',
        body: 'See each charge on an estimate explained, compare estimates, get questions to ask, and find financial help near you. If your pet needs urgent care, don’t wait — contact your vet or an emergency hospital right away.',
      },
    ],
  },
  {
    slug: 'reports-and-sharing',
    title: 'Reports and sharing safely',
    summary: 'Vet Visit Prep, the Health Passport, the Emergency Pet Card and share links.',
    sections: [
      {
        heading: 'Nothing is public by default',
        body: 'Reports stay inside your account until you make a share link or download a copy yourself.',
      },
      {
        heading: 'Share links',
        body: 'A share link shows a frozen copy of the report as it was when you made the link. Links expire (up to 90 days), can have a passcode, and can be turned off at any time. You can see how often each was opened.',
      },
      {
        heading: 'Emergency Pet Card',
        body: 'Keep the card current so a sitter or neighbor has the essentials. On the phone app it’s also saved on your device so it opens without a connection.',
      },
    ],
  },
  {
    slug: 'lost-pet',
    title: 'If your pet is lost',
    summary: 'Make a flyer and a share link quickly — and what PawPilot can’t do.',
    sections: [
      {
        heading: 'Make the information pack',
        body: 'Open your pet → If lost. Check the photo and description, choose which contact details to show, then download the flyer or make a share link to post.',
      },
      {
        heading: 'Privacy',
        body: 'You choose whether your phone, email or other contacts appear. Making a public link asks for your password first, and you can turn it off when your pet is home.',
      },
      {
        heading: 'No tracking',
        body: 'PawPilot doesn’t track where pets are. Also contact your microchip registry, local shelters and animal control.',
      },
    ],
  },
  {
    slug: 'privacy-and-data',
    title: 'Your privacy and your data',
    summary: 'What we store, who can see it, and how to download or delete it.',
    sections: [
      {
        heading: 'Private by design',
        body: 'Only people in your household see your pets, and only with the permissions you give them. Files are stored privately and opened with short-lived links.',
      },
      {
        heading: 'Download everything',
        body: 'Settings → Privacy → Download my data gives you a ZIP with your records as files you can open, plus your documents.',
      },
      {
        heading: 'Delete your account',
        body: 'Settings → Account → Delete account. There’s a 7-day grace period in case you change your mind.',
      },
    ],
  },
];
export const helpArticle = (slug: string) => HELP_ARTICLES.find((a) => a.slug === slug) ?? null;
