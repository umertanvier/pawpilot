import 'server-only';
import {
  AppError,
  type MeResponse,
  type OnboardingUpdateInput,
  type PrivacyPrefsInput,
  type UpdateProfileInput,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { withUser, type Tx } from '../db';
import { audit } from './audit';

type ProfileRow = {
  id: string;
  email: string;
  full_name: string;
  display_name: string | null;
  phone: string | null;
  avatar_path: string | null;
  timezone: string;
  weight_unit: 'lb' | 'kg';
  zip_code: string | null;
  onboarding_state: Record<string, unknown>;
  privacy_prefs: Record<string, unknown>;
};

async function loadMe(tx: Tx, ctx: AuthContext): Promise<MeResponse> {
  const [p] = await tx<ProfileRow[]>`
    select id, email::text, full_name, display_name, phone, avatar_path, timezone, weight_unit,
           zip_code, onboarding_state, privacy_prefs
    from public.profiles where id = ${ctx.userId}`;
  if (!p)
    throw new AppError('UNAUTHENTICATED', 'Your account could not be found. Please sign in again.');

  const households = await tx<
    {
      id: string;
      name: string;
      role: MeResponse['households'][number]['role'];
      plan: MeResponse['households'][number]['plan'];
    }[]
  >`
    select h.id, h.name, m.role, public.pp_household_plan(h.id) as plan
    from public.household_members m
    join public.households h on h.id = m.household_id
    where m.user_id = ${ctx.userId} and m.status = 'active'
    order by (m.role = 'owner') desc, h.created_at`;

  const [del] = await tx<{ scheduled_purge_at: Date }[]>`
    select scheduled_purge_at from public.account_deletion_requests
    where user_id = ${ctx.userId} and cancelled_at is null and completed_at is null`;

  const pp = p.privacy_prefs ?? {};
  return {
    id: p.id,
    email: p.email,
    emailVerified: true,
    fullName: p.full_name,
    displayName: p.display_name,
    phone: p.phone,
    avatarUrl: null,
    timezone: p.timezone,
    weightUnit: p.weight_unit,
    zipCode: p.zip_code,
    onboarding: p.onboarding_state ?? {},
    privacy: {
      aiProcessingConsent: Boolean(pp.ai_processing_consent_at),
      marketingEmailOptIn: pp.marketing_email_opt_in === true,
      analyticsOptIn: pp.analytics_opt_in === true,
    },
    households: households.map((h) => ({ id: h.id, name: h.name, role: h.role, plan: h.plan })),
    deletionScheduledAt: del ? new Date(del.scheduled_purge_at).toISOString() : null,
  };
}

export async function getMe(ctx: AuthContext): Promise<MeResponse> {
  return withUser(ctx, (tx) => loadMe(tx, ctx));
}

export async function updateProfile(
  ctx: AuthContext,
  input: UpdateProfileInput,
): Promise<MeResponse> {
  return withUser(ctx, async (tx) => {
    const cols: Record<string, unknown> = {};
    if (input.fullName !== undefined) cols.full_name = input.fullName;
    if (input.displayName !== undefined) cols.display_name = input.displayName || null;
    if (input.phone !== undefined) cols.phone = input.phone || null;
    if (input.timezone !== undefined) cols.timezone = input.timezone;
    if (input.weightUnit !== undefined) cols.weight_unit = input.weightUnit;
    if (input.zipCode !== undefined) cols.zip_code = input.zipCode || null;
    const keys = Object.keys(cols);
    if (keys.length) {
      await tx`update public.profiles set ${tx(cols, keys)} where id = ${ctx.userId}`;
      await audit(tx, null, 'account.profile_updated', 'profile', ctx.userId, null, {
        changed_fields: keys,
      });
    }
    return loadMe(tx, ctx);
  });
}

export async function updatePrivacy(
  ctx: AuthContext,
  input: PrivacyPrefsInput,
): Promise<MeResponse> {
  return withUser(ctx, async (tx) => {
    const patch: Record<string, unknown> = {};
    if (input.aiProcessingConsent !== undefined)
      patch.ai_processing_consent_at = input.aiProcessingConsent ? new Date().toISOString() : null;
    if (input.marketingEmailOptIn !== undefined)
      patch.marketing_email_opt_in = input.marketingEmailOptIn;
    if (input.analyticsOptIn !== undefined) patch.analytics_opt_in = input.analyticsOptIn;
    await tx`update public.profiles set privacy_prefs = privacy_prefs || ${tx.json(patch as never)} where id = ${ctx.userId}`;
    await audit(tx, null, 'account.privacy_updated', 'profile', ctx.userId, null, {
      changed_fields: Object.keys(patch),
    });
    return loadMe(tx, ctx);
  });
}

export async function updateOnboarding(
  ctx: AuthContext,
  input: OnboardingUpdateInput,
): Promise<MeResponse> {
  return withUser(ctx, async (tx) => {
    const patch: Record<string, unknown> = {};
    if (input.step && input.status) patch[input.step] = input.status;
    if (input.dismissed !== undefined) patch.dismissed = input.dismissed;
    await tx`update public.profiles set onboarding_state = onboarding_state || ${tx.json(patch as never)} where id = ${ctx.userId}`;
    return loadMe(tx, ctx);
  });
}
