/**
 * Validation schemas shared by web forms, mobile forms and the API.
 * The API re-validates everything — client validation is for convenience only.
 */
import { z } from 'zod';
import { isValidTimeZone } from './time';
import { PLAN_CODES } from './plans';

export const PASSWORD_MIN_LENGTH = 10;

const trimmed = (max: number) =>
  z.string().trim().max(max, `Please keep this under ${max} characters.`);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'That email address is too long.')
  .pipe(z.email('Please enter a valid email address.'));

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(128, 'Please use 128 characters or fewer.');

export const fullNameSchema = trimmed(120).min(1, 'Please enter your name.');

export const timezoneSchema = z
  .string()
  .refine(isValidTimeZone, 'Please choose a valid time zone.');

export const zipCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{5}$/, 'Please enter a 5-digit US ZIP code.');

// ── Auth ────────────────────────────────────────────────────────────────────
export const signUpSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  password: passwordSchema,
  ageConfirmed: z.literal(true, 'You must be 18 or older to create an account.'),
  termsAccepted: z.literal(true, 'Please accept the Terms and Privacy Policy.'),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Please enter your password.').max(128),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const reauthSchema = z.object({
  password: z.string().min(1, 'Please enter your password.').max(128),
});
export type ReauthInput = z.infer<typeof reauthSchema>;

export const changePasswordSchema = z
  .object({ newPassword: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const changeEmailSchema = z.object({ newEmail: emailSchema });
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;

// ── Profile ─────────────────────────────────────────────────────────────────
export const updateProfileSchema = z
  .object({
    fullName: fullNameSchema,
    displayName: trimmed(60).nullable(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/, 'Please enter a valid phone number.')
      .nullable(),
    timezone: timezoneSchema,
    weightUnit: z.enum(['lb', 'kg']),
    zipCode: zipCodeSchema.nullable(),
  })
  .partial();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const privacyPrefsSchema = z
  .object({
    aiProcessingConsent: z.boolean(),
    marketingEmailOptIn: z.boolean(),
    analyticsOptIn: z.boolean(),
  })
  .partial();
export type PrivacyPrefsInput = z.infer<typeof privacyPrefsSchema>;

export const ONBOARDING_STEPS = [
  'add_pet',
  'upload_records',
  'set_reminders',
  'invite_members',
  'how_it_works',
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const onboardingUpdateSchema = z.object({
  step: z.enum(ONBOARDING_STEPS).optional(),
  status: z.enum(['done', 'skipped']).optional(),
  dismissed: z.boolean().optional(),
});
export type OnboardingUpdateInput = z.infer<typeof onboardingUpdateSchema>;

// ── Households ──────────────────────────────────────────────────────────────
export const createHouseholdSchema = z.object({
  name: trimmed(80).min(1, 'Please name your household.'),
  timezone: timezoneSchema,
});
export type CreateHouseholdInput = z.infer<typeof createHouseholdSchema>;

// ── Account deletion ────────────────────────────────────────────────────────
export const accountDeletionSchema = z.object({
  confirmText: z.literal('DELETE', 'Type DELETE to confirm.'),
  /** For households the user owns that still have other members. */
  householdActions: z
    .array(
      z.object({
        householdId: z.uuid(),
        action: z.enum(['delete', 'transfer']),
        transferToUserId: z.uuid().optional(),
      }),
    )
    .default([]),
});
export type AccountDeletionInput = z.infer<typeof accountDeletionSchema>;

// ── Support ─────────────────────────────────────────────────────────────────
export const SUPPORT_TYPES = [
  'contact',
  'bug_report',
  'feedback',
  'account_deletion_help',
  'billing',
] as const;
export const supportRequestSchema = z.object({
  type: z.enum(SUPPORT_TYPES),
  email: emailSchema,
  subject: trimmed(150).min(3, 'Please add a short subject.'),
  message: trimmed(5000).min(10, 'Please tell us a little more (at least 10 characters).'),
  appPlatform: z.enum(['web', 'ios', 'android']).default('web'),
  appVersion: trimmed(40).optional(),
  /** Honeypot for bots — must be empty. */
  website: z.string().max(0).optional(),
});
export type SupportRequestInput = z.infer<typeof supportRequestSchema>;

// ── Responses (output schemas) ──────────────────────────────────────────────
export const meResponseSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  emailVerified: z.boolean(),
  fullName: z.string(),
  displayName: z.string().nullable(),
  phone: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  timezone: z.string(),
  weightUnit: z.enum(['lb', 'kg']),
  zipCode: z.string().nullable(),
  onboarding: z.record(z.string(), z.unknown()),
  privacy: z.object({
    aiProcessingConsent: z.boolean(),
    marketingEmailOptIn: z.boolean(),
    analyticsOptIn: z.boolean(),
  }),
  households: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      role: z.enum(['owner', 'family', 'caregiver', 'sitter']),
      plan: z.enum(PLAN_CODES),
      /** Reminders and the calendar run on the household's time zone. */
      timezone: z.string(),
    }),
  ),
  deletionScheduledAt: z.string().nullable(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/** Turn a Zod error into `{ field: message }` for forms and API responses. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
