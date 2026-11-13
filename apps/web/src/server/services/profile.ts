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
import { processPetPhoto } from '../images';
import { fileStore } from '../storage';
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
      timezone: string;
    }[]
  >`
    select h.id, h.name, m.role, public.pp_household_plan(h.id) as plan, h.timezone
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
    avatarUrl: p.avatar_path
      ? `/api/v1/me/photo?v=${p.avatar_path.split('/').pop()!.slice(0, 8)}`
      : null,
    timezone: p.timezone,
    weightUnit: p.weight_unit,
    zipCode: p.zip_code,
    onboarding: p.onboarding_state ?? {},
    privacy: {
      aiProcessingConsent: Boolean(pp.ai_processing_consent_at),
      marketingEmailOptIn: pp.marketing_email_opt_in === true,
      analyticsOptIn: pp.analytics_opt_in === true,
    },
    households: households.map((h) => ({
      id: h.id,
      name: h.name,
      role: h.role,
      plan: h.plan,
      timezone: h.timezone,
    })),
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

// ── Profile photo (Module 26: account profile photo) ───────────────────────
// Stored in the private `avatars` bucket; served only through /api/v1/me/photo after auth.
const avatarFiles = (base: string) => [`${base}-1024.jpg`, `${base}-256.jpg`];

async function removeAvatarFiles(base: string) {
  try {
    await fileStore().remove('avatars', avatarFiles(base));
  } catch {
    // Best effort; orphaned private files are swept by the storage clean-up job.
  }
}

export async function setAvatar(ctx: AuthContext, bytes: Uint8Array): Promise<MeResponse> {
  const processed = await processPetPhoto(bytes); // same pipeline: re-encode, strip EXIF/GPS
  const base = `user/${ctx.userId}/${crypto.randomUUID()}`;
  const [large, thumb] = avatarFiles(base) as [string, string];
  await fileStore().put('avatars', large, processed.large, 'image/jpeg');
  await fileStore().put('avatars', thumb, processed.thumb, 'image/jpeg');
  const { me, previous } = await withUser(ctx, async (tx) => {
    const [row] = await tx<{ avatar_path: string | null }[]>`
      select avatar_path from public.profiles where id = ${ctx.userId}`;
    await tx`update public.profiles set avatar_path = ${base} where id = ${ctx.userId}`;
    await audit(tx, null, 'account.photo_updated', 'profile', ctx.userId, null, {});
    return { me: await loadMe(tx, ctx), previous: row?.avatar_path ?? null };
  });
  if (previous) await removeAvatarFiles(previous);
  return me;
}

export async function removeAvatar(ctx: AuthContext): Promise<MeResponse> {
  const { me, previous } = await withUser(ctx, async (tx) => {
    const [row] = await tx<{ avatar_path: string | null }[]>`
      select avatar_path from public.profiles where id = ${ctx.userId}`;
    await tx`update public.profiles set avatar_path = null where id = ${ctx.userId}`;
    await audit(tx, null, 'account.photo_removed', 'profile', ctx.userId, null, {});
    return { me: await loadMe(tx, ctx), previous: row?.avatar_path ?? null };
  });
  if (previous) await removeAvatarFiles(previous);
  return me;
}

export async function readAvatar(ctx: AuthContext, size: 'large' | 'thumb'): Promise<Uint8Array> {
  const base = await withUser(ctx, async (tx) => {
    const [row] = await tx<{ avatar_path: string | null }[]>`
      select avatar_path from public.profiles where id = ${ctx.userId}`;
    if (!row?.avatar_path) throw new AppError('NOT_FOUND', 'No photo.');
    return row.avatar_path;
  });
  const [large, thumb] = avatarFiles(base) as [string, string];
  const bytes = await fileStore().get('avatars', size === 'large' ? large : thumb);
  if (!bytes) throw new AppError('NOT_FOUND', 'No photo.');
  return bytes;
}
