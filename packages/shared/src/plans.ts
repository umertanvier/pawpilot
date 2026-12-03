/**
 * Central subscription configuration (PRODUCT_SPEC.md §5, master command §20).
 *
 * THIS IS THE ONLY PLACE plan limits and features are defined in code.
 * The same values are seeded into the `plan_definitions` table by migration, and the
 * server reads the table at runtime, so limits can be changed without an app release.
 * A unit test checks this file and the migration seed stay identical.
 *
 * Prices are proposals (D-007; Phase 8 assumed $2.99/$24.99 Plus and $5.99/$49.99 Family with a
 * 7-day trial). What people pay is set in App Store Connect, Google Play and Paddle.
 */

export const PLAN_CODES = ['free', 'plus', 'family'] as const;
export type PlanCode = (typeof PLAN_CODES)[number];

export interface PlanLimits {
  maxPets: number;
  /** Household members in addition to the owner. */
  maxMembers: number;
  storageBytes: number;
  aiExtractionsPerMonth: number;
  aiMessagesPerMonth: number;
  maxFileMb: number;
  maxPagesPerDocument: number;
}

export interface PlanFeatures {
  advancedReminders: boolean;
  expenses: boolean;
  vetVisitPrep: boolean;
  downloadableReports: boolean;
  sitterMode: boolean;
  insurance: boolean;
  claimPack: boolean;
  caregiverCoordination: boolean;
  vetBillRescue: boolean;
  assistanceFinder: boolean;
  naturalLanguageSearch: boolean;
  emergencyCard: boolean;
}

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  /** Proposed display price in USD cents per month (0 = free). Final prices come from the stores. */
  proposedMonthlyPriceCents: number;
  /** Proposed yearly price in USD cents (0 = free) — D-007, assumed in Phase 8. */
  proposedAnnualPriceCents: number;
  limits: PlanLimits;
  features: PlanFeatures;
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

export const PLANS: Record<PlanCode, PlanDefinition> = {
  free: {
    code: 'free',
    name: 'Free',
    proposedMonthlyPriceCents: 0,
    proposedAnnualPriceCents: 0,
    limits: {
      maxPets: 1,
      maxMembers: 1,
      storageBytes: 250 * MB,
      aiExtractionsPerMonth: 3,
      aiMessagesPerMonth: 10,
      maxFileMb: 20,
      maxPagesPerDocument: 30,
    },
    features: {
      advancedReminders: false,
      expenses: false,
      vetVisitPrep: false,
      downloadableReports: false,
      sitterMode: false,
      insurance: false,
      claimPack: false,
      caregiverCoordination: false,
      vetBillRescue: false,
      assistanceFinder: true,
      naturalLanguageSearch: false,
      emergencyCard: true,
    },
  },
  plus: {
    code: 'plus',
    name: 'Plus',
    proposedMonthlyPriceCents: 299,
    proposedAnnualPriceCents: 2499,
    limits: {
      maxPets: 3,
      maxMembers: 2,
      storageBytes: 2 * GB,
      aiExtractionsPerMonth: 30,
      aiMessagesPerMonth: 150,
      maxFileMb: 20,
      maxPagesPerDocument: 30,
    },
    features: {
      advancedReminders: true,
      expenses: true,
      vetVisitPrep: true,
      downloadableReports: true,
      sitterMode: false,
      insurance: false,
      claimPack: false,
      caregiverCoordination: false,
      vetBillRescue: true,
      assistanceFinder: true,
      naturalLanguageSearch: true,
      emergencyCard: true,
    },
  },
  family: {
    code: 'family',
    name: 'Family',
    proposedMonthlyPriceCents: 599,
    proposedAnnualPriceCents: 4999,
    limits: {
      maxPets: 10,
      maxMembers: 8,
      storageBytes: 10 * GB,
      aiExtractionsPerMonth: 100,
      aiMessagesPerMonth: 500,
      maxFileMb: 20,
      maxPagesPerDocument: 30,
    },
    features: {
      advancedReminders: true,
      expenses: true,
      vetVisitPrep: true,
      downloadableReports: true,
      sitterMode: true,
      insurance: true,
      claimPack: true,
      caregiverCoordination: true,
      vetBillRescue: true,
      assistanceFinder: true,
      naturalLanguageSearch: true,
      emergencyCard: true,
    },
  },
};

export type PlanLimitKey = keyof PlanLimits;
export type PlanFeatureKey = keyof PlanFeatures;

export function getPlan(code: PlanCode): PlanDefinition {
  return PLANS[code];
}

export function formatBytes(bytes: number): string {
  if (bytes >= GB) return `${+(bytes / GB).toFixed(1)} GB`;
  if (bytes >= MB) return `${Math.round(bytes / MB)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}
