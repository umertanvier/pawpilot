import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import {
  AppError,
  PET_PERMISSIONS,
  ROLE_LABELS,
  ROLE_TEMPLATES,
  normalizePermissions,
  type HouseholdRole,
  type InvitationDto,
  type InvitationPreviewDto,
  type InviteInput,
  type MemberDto,
  type PermissionFlags,
  type SitterAccessDto,
  type VisibleSections,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { memberPermissionsSchema } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';
import { emailConfigured, env } from '../env';
import { EmailServiceError, sendEmail } from '../notify/email';
import { notifyUser } from '../notify/engine';
import { audit } from './audit';

/**
 * Household members, invitations and per-pet permissions (M09). Reads go through RLS; the
 * writes that RLS doesn't allow (joining, role changes, removal) run on the server after an
 * explicit owner check, and every one of them is audited.
 */

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

type MemberRow = {
  id: string;
  user_id: string;
  role: HouseholdRole;
  joined_at: Date;
  full_name: string;
  display_name: string | null;
  has_avatar: boolean;
  email: string | null;
};
const nameOf = (r: { full_name: string; display_name: string | null }) =>
  r.display_name?.trim() || r.full_name || 'Member';

/** The caller's active role in a household, or null. */
export async function myRole(ctx: AuthContext, householdId: string): Promise<HouseholdRole | null> {
  const [r] = await withUser(
    ctx,
    (tx) =>
      tx<{ role: HouseholdRole | null }[]>`select public.pp_household_role(${householdId}) as role`,
  );
  return r?.role ?? null;
}

export async function requireOwner(ctx: AuthContext, householdId: string) {
  if ((await myRole(ctx, householdId)) !== 'owner')
    throw new AppError('FORBIDDEN', 'Only the household owner can do that.');
}

function flagsFromRow(r: Record<string, unknown>): PermissionFlags {
  return Object.fromEntries(
    PET_PERMISSIONS.map((p) => [p, Boolean(r[`can_${p}`])]),
  ) as PermissionFlags;
}

function sitterState(a: {
  starts_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
}): SitterAccessDto['state'] {
  if (a.revoked_at) return 'revoked';
  const t = now().getTime();
  if (t < new Date(a.starts_at).getTime()) return 'upcoming';
  if (t >= new Date(a.expires_at).getTime()) return 'ended';
  return 'active';
}

async function sitterAccessesFor(
  tx: Tx,
  householdId: string,
): Promise<Map<string, SitterAccessDto[]>> {
  const rows = await tx<
    {
      id: string;
      member_id: string;
      label: string | null;
      starts_at: Date;
      expires_at: Date;
      revoked_at: Date | null;
      visible_sections: Partial<VisibleSections>;
      created_at: Date;
      member_name: string;
      pet_ids: string[] | null;
      has_instructions: boolean;
    }[]
  >`
    select sa.id, sa.member_id, sa.label, sa.starts_at, sa.expires_at, sa.revoked_at, sa.visible_sections, sa.created_at,
           coalesce(nullif(mp.display_name, ''), mp.full_name) as member_name,
           si.pet_ids, si.id is not null as has_instructions
      from public.sitter_access sa
      join public.household_members m on m.id = sa.member_id
      left join public.member_profiles mp on mp.id = m.user_id
      left join public.sitter_instructions si on si.sitter_access_id = sa.id
     where sa.household_id = ${householdId}
     order by sa.starts_at desc`;
  const map = new Map<string, SitterAccessDto[]>();
  for (const r of rows) {
    const dto: SitterAccessDto = {
      id: r.id,
      memberId: r.member_id,
      memberName: r.member_name ?? 'Sitter',
      label: r.label,
      startsAt: new Date(r.starts_at).toISOString(),
      expiresAt: new Date(r.expires_at).toISOString(),
      revokedAt: iso(r.revoked_at),
      petIds: r.pet_ids ?? [],
      visibleSections: {
        health: Boolean(r.visible_sections?.health),
        documents: Boolean(r.visible_sections?.documents),
      },
      state: sitterState(r),
      hasInstructions: r.has_instructions,
      createdAt: new Date(r.created_at).toISOString(),
    };
    map.set(r.member_id, [...(map.get(r.member_id) ?? []), dto]);
  }
  return map;
}

export async function listMembers(ctx: AuthContext, householdId: string): Promise<MemberDto[]> {
  const role = await myRole(ctx, householdId);
  if (!role) throw new AppError('NOT_FOUND', 'We couldn’t find that household.');
  return withUser(ctx, async (tx) => {
    const members = await tx<MemberRow[]>`
      select m.id, m.user_id, m.role, m.joined_at, coalesce(mp.full_name, '') as full_name, mp.display_name, coalesce(mp.has_avatar, false) as has_avatar,
             null::text as email
        from public.household_members m
        left join public.member_profiles mp on mp.id = m.user_id
       where m.household_id = ${householdId} and m.status = 'active'
       order by (m.role = 'owner') desc, m.joined_at`;
    const perms = await tx<
      (Record<string, unknown> & { member_id: string; pet_id: string; pet_name: string })[]
    >`
      select pp.*, p.name as pet_name from public.pet_permissions pp join public.pets p on p.id = pp.pet_id
       where pp.household_id = ${householdId} and p.archived_at is null order by p.name`;
    const sitters = await sitterAccessesFor(tx, householdId);
    const emails =
      role === 'owner'
        ? await withService(
            (s) => s<{ id: string; email: string }[]>`
            select p.id, p.email::text as email from public.profiles p
             where p.id in (select user_id from public.household_members where household_id = ${householdId} and status = 'active')`,
          )
        : [];
    const emailOf = new Map(emails.map((e) => [e.id, e.email]));
    return members.map((m) => ({
      id: m.id,
      userId: m.user_id,
      name: nameOf(m),
      email:
        role === 'owner'
          ? (emailOf.get(m.user_id) ?? null)
          : m.user_id === ctx.userId
            ? ctx.email
            : null,
      hasAvatar: m.has_avatar,
      role: m.role,
      isYou: m.user_id === ctx.userId,
      joinedAt: new Date(m.joined_at).toISOString(),
      pets: perms
        .filter((p) => p.member_id === m.id)
        .map((p) => ({ petId: p.pet_id, petName: p.pet_name, permissions: flagsFromRow(p) })),
      sitterAccess: sitters.get(m.id) ?? [],
    }));
  });
}

/** Owner changes a member's role (family ⇄ caregiver). Permissions are reset to the role's defaults. */
export async function changeRole(
  ctx: AuthContext,
  householdId: string,
  memberId: string,
  role: 'family' | 'caregiver',
): Promise<void> {
  await requireOwner(ctx, householdId);
  await withService(async (tx) => {
    const [m] = await tx<{ id: string; role: HouseholdRole; user_id: string }[]>`
      select id, role, user_id from public.household_members where id = ${memberId} and household_id = ${householdId} and status = 'active'`;
    if (!m) throw new AppError('NOT_FOUND', 'That member is no longer in the household.');
    if (m.role === 'owner')
      throw new AppError('VALIDATION_FAILED', 'To change the owner, transfer ownership instead.');
    if (m.role === 'sitter')
      throw new AppError('VALIDATION_FAILED', 'A sitter’s access is managed in Sitter Mode.');
    if (m.role === role) return;
    await tx`update public.household_members set role = ${role}, permissions_template = ${role} where id = ${m.id}`;
    const t = ROLE_TEMPLATES[role];
    await tx`update public.pet_permissions set ${tx(flagCols(t))} where member_id = ${m.id}`;
  });
  await withUser(ctx, (tx) =>
    audit(tx, householdId, 'member.role_changed', 'member', memberId, null, { role }),
  );
}

function flagCols(f: PermissionFlags): Record<string, boolean> {
  const n = normalizePermissions(f);
  return Object.fromEntries(PET_PERMISSIONS.map((p) => [`can_${p}`, n[p]]));
}

/** Owner replaces a member's per-pet flags. Pets not listed lose access. */
export async function setPermissions(
  ctx: AuthContext,
  householdId: string,
  memberId: string,
  input: z.output<typeof memberPermissionsSchema>,
): Promise<MemberDto> {
  await requireOwner(ctx, householdId);
  await withUser(ctx, async (tx) => {
    const [m] = await tx<{ id: string; role: HouseholdRole }[]>`
      select id, role from public.household_members where id = ${memberId} and household_id = ${householdId} and status = 'active'`;
    if (!m) throw new AppError('NOT_FOUND', 'That member is no longer in the household.');
    if (m.role === 'owner')
      throw new AppError('VALIDATION_FAILED', 'The owner always has full access.');
    const pets = await tx<
      { id: string }[]
    >`select id from public.pets where household_id = ${householdId}`;
    const valid = new Set(pets.map((p) => p.id));
    for (const p of input.pets)
      if (!valid.has(p.petId))
        throw new AppError('VALIDATION_FAILED', 'One of those pets isn’t in this household.');
    const keep = input.pets.map((p) => p.petId);
    await tx`delete from public.pet_permissions where member_id = ${m.id} and not (pet_id = any(${keep}))`;
    for (const p of input.pets) {
      // Sitters can only ever view, see what the owner selected, and complete tasks.
      const flags =
        m.role === 'sitter'
          ? {
              ...normalizePermissions(p.permissions),
              edit_records: false,
              manage_documents: false,
              manage_expenses: false,
              manage_sharing: false,
              invite: false,
            }
          : normalizePermissions(p.permissions);
      const cols = {
        household_id: householdId,
        pet_id: p.petId,
        member_id: m.id,
        ...flagCols(flags),
      };
      await tx`insert into public.pet_permissions ${tx(cols)}
               on conflict (pet_id, member_id) do update set ${tx(flagCols(flags))}`;
    }
    await audit(tx, householdId, 'permissions.changed', 'member', memberId, null, {
      pets: keep.length,
    });
  });
  const list = await listMembers(ctx, householdId);
  return list.find((x) => x.id === memberId)!;
}

/** Owner removes a member (or a member leaves). Their open sitter access ends and assignments go. */
export async function removeMember(
  ctx: AuthContext,
  householdId: string,
  memberId: string,
): Promise<void> {
  const role = await myRole(ctx, householdId);
  const [m] = await withService(
    (tx) => tx<{ id: string; role: HouseholdRole; user_id: string }[]>`
    select id, role, user_id from public.household_members where id = ${memberId} and household_id = ${householdId} and status = 'active'`,
  );
  if (!m) throw new AppError('NOT_FOUND', 'That member is no longer in the household.');
  const leaving = m.user_id === ctx.userId;
  if (!leaving && role !== 'owner')
    throw new AppError('FORBIDDEN', 'Only the household owner can remove members.');
  if (m.role === 'owner')
    throw new AppError(
      'VALIDATION_FAILED',
      'The owner can’t leave. Transfer ownership first, or delete the household from Settings.',
    );
  await withUser(ctx, (tx) =>
    audit(tx, householdId, leaving ? 'member.left' : 'member.removed', 'member', memberId, null, {
      role: m.role,
    }),
  );
  await withService(async (tx) => {
    await tx`update public.household_members set status = 'removed', removed_at = now(), removed_by = ${ctx.userId} where id = ${m.id}`;
    await tx`delete from public.pet_permissions where member_id = ${m.id}`;
    await tx`delete from public.task_assignments where member_id = ${m.id}`;
    await tx`update public.sitter_access set revoked_at = coalesce(revoked_at, now()), revoked_by = ${ctx.userId} where member_id = ${m.id} and revoked_at is null and expires_at > now()`;
    await tx`update public.reminders set recipients = array_remove(recipients, ${m.user_id}) where household_id = ${householdId} and ${m.user_id} = any(recipients)`;
  });
  if (!leaving) {
    await notifyUser(m.user_id, {
      householdId: null,
      category: 'account',
      title: 'Your access was removed',
      body: 'You are no longer a member of the household. Your own account is unchanged.',
      deepLink: '/dashboard',
      dedupeKey: `member:${m.id}:removed`,
    });
  }
}

export async function transferOwnership(
  ctx: AuthContext,
  householdId: string,
  memberId: string,
): Promise<void> {
  await requireOwner(ctx, householdId);
  await withUser(
    ctx,
    (tx) => tx`select public.pp_transfer_ownership(${householdId}, ${memberId})`,
  ).catch((e) => {
    const msg = String((e as Error).message ?? '');
    if (msg.includes('ALREADY_OWNS_HOUSEHOLD'))
      throw new AppError('CONFLICT', 'That person already owns another household.');
    if (msg.includes('new owner must'))
      throw new AppError(
        'VALIDATION_FAILED',
        'The new owner must be a family member or caregiver.',
      );
    throw e;
  });
  const [m] = await withService(
    (tx) =>
      tx<
        { user_id: string }[]
      >`select user_id from public.household_members where id = ${memberId}`,
  );
  if (m)
    await notifyUser(m.user_id, {
      householdId,
      category: 'account',
      title: 'You are now the household owner',
      body: 'Ownership of the household was transferred to you. You manage members, pets and the plan from now on.',
      deepLink: '/family',
      dedupeKey: `household:${householdId}:owner:${m.user_id}`,
      urgent: true,
    });
}

// ───────────────────────────── invitations ─────────────────────────────

type InvRow = {
  id: string;
  household_id: string;
  email: string;
  role: InvitationDto['role'];
  status: InvitationDto['status'];
  pet_scope: InvitationDto['petScope'];
  sitter_starts_at: Date | null;
  sitter_expires_at: Date | null;
  visible_sections: Partial<VisibleSections>;
  message: string | null;
  expires_at: Date;
  last_sent_at: Date | null;
  resent_count: number;
  created_at: Date;
  invited_by: string | null;
  inviter_name: string | null;
};

const INV = (tx: Tx) => tx`
  select i.*, coalesce(nullif(mp.display_name, ''), mp.full_name) as inviter_name
    from public.household_invitations i
    left join public.member_profiles mp on mp.id = i.invited_by`;

function invDto(r: InvRow): InvitationDto {
  const expired = r.status === 'pending' && new Date(r.expires_at) <= now();
  return {
    id: r.id,
    email: r.email,
    role: r.role,
    status: expired ? 'expired' : r.status,
    petScope: r.pet_scope ?? [],
    sitterStartsAt: iso(r.sitter_starts_at),
    sitterExpiresAt: iso(r.sitter_expires_at),
    message: r.message,
    invitedBy: r.inviter_name,
    expiresAt: new Date(r.expires_at).toISOString(),
    lastSentAt: iso(r.last_sent_at),
    resentCount: r.resent_count,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function listInvitations(
  ctx: AuthContext,
  householdId: string,
): Promise<InvitationDto[]> {
  const rows = await withUser(
    ctx,
    (tx) =>
      tx<
        InvRow[]
      >`${INV(tx)} where i.household_id = ${householdId} order by i.created_at desc limit 100`,
  );
  return rows.map(invDto);
}

async function canInvite(ctx: AuthContext, householdId: string): Promise<boolean> {
  const role = await myRole(ctx, householdId);
  if (role === 'owner') return true;
  if (!role || role === 'sitter') return false;
  const [r] = await withUser(
    ctx,
    (tx) => tx<{ ok: boolean }[]>`
    select exists (select 1 from public.pet_permissions pp join public.household_members m on m.id = pp.member_id
                    where m.household_id = ${householdId} and m.user_id = ${ctx.userId} and pp.can_invite) as ok`,
  );
  return Boolean(r?.ok);
}

async function sendInvitationEmail(inv: {
  email: string;
  household: string;
  inviter: string;
  role: InvitationDto['role'];
  link: string;
  message: string | null;
  expiresAt: Date;
}): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    await sendEmail({
      to: inv.email,
      subject: `${inv.inviter} invited you to help care for pets in ${inv.household}`,
      heading: `You’re invited to ${inv.household} on PawPilot`,
      body: [
        `${inv.inviter} invited you as a ${ROLE_LABELS[inv.role].toLowerCase()}.`,
        inv.message ? `“${inv.message}”` : '',
        `This invitation is for ${inv.email} and works until ${inv.expiresAt.toLocaleDateString('en-US', { dateStyle: 'medium' })}. Sign up or sign in with this email address, then accept.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      actionLabel: 'Open the invitation',
      actionUrl: inv.link,
      footer:
        'If you weren’t expecting this, you can ignore it. Nothing happens unless you accept.',
      idempotencyKey: `invite-${hashToken(inv.link).slice(0, 24)}-${Date.now().toString(36)}`,
    });
    return true;
  } catch (e) {
    if (e instanceof EmailServiceError && !e.retryable) return false;
    return false;
  }
}

/** Invite someone by email. Always returns a link the inviter can share; emails it too when email is set up. */
export async function invite(
  ctx: AuthContext,
  householdId: string,
  input: InviteInput,
): Promise<InvitationDto> {
  if (!(await canInvite(ctx, householdId)))
    throw new AppError(
      'FORBIDDEN',
      'You don’t have permission to invite people to this household.',
    );
  const email = input.email.toLowerCase();
  if (email === ctx.email.toLowerCase())
    throw new AppError('VALIDATION_FAILED', 'That’s your own email address.', {
      fields: { email: 'That’s you.' },
    });
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now().getTime() + input.expiresInDays * 86_400_000);
  const row = await withService(async (tx) => {
    const [h] = await tx<{ name: string; limit: number; count: number }[]>`
      select h.name, coalesce(public.pp_plan_limit(h.id, 'maxMembers'), 1)::int as "limit",
             (select count(*)::int from public.household_members m where m.household_id = h.id and m.status = 'active') as count
        from public.households h where h.id = ${householdId}`;
    if (!h) throw new AppError('NOT_FOUND');
    const pending = await tx<
      { count: number }[]
    >`select count(*)::int as count from public.household_invitations where household_id = ${householdId} and status = 'pending' and expires_at > now()`;
    if (h.count + (pending[0]?.count ?? 0) >= h.limit)
      throw new AppError(
        'PLAN_REQUIRED',
        `Your plan allows ${h.limit} household member${h.limit === 1 ? '' : 's'}, including you and pending invitations.`,
        { details: { limit: 'maxMembers' } },
      );
    const [already] = await tx<{ id: string }[]>`
      select m.id from public.household_members m join public.profiles p on p.id = m.user_id
       where m.household_id = ${householdId} and m.status = 'active' and p.email = ${email}`;
    if (already)
      throw new AppError('CONFLICT', 'That person is already a member of this household.', {
        fields: { email: 'Already a member.' },
      });
    const pets = await tx<
      { id: string }[]
    >`select id from public.pets where household_id = ${householdId} and archived_at is null`;
    const scope = (input.petScope ?? pets.map((p) => ({ petId: p.id, permissions: {} })))
      .filter((s) => pets.some((p) => p.id === s.petId))
      .map((s) => ({
        petId: s.petId,
        permissions: {
          ...ROLE_TEMPLATES[input.role],
          ...s.permissions,
          ...(input.role === 'sitter'
            ? {
                view: true,
                view_health: input.visibleSections.health,
                view_documents: input.visibleSections.documents,
                complete_tasks: true,
              }
            : {}),
        },
      }));
    if (!scope.length)
      throw new AppError('VALIDATION_FAILED', 'Choose at least one pet this person may see.', {
        fields: { petScope: 'Choose at least one pet.' },
      });
    await tx`update public.household_invitations set status = 'expired' where household_id = ${householdId} and email = ${email} and status = 'pending' and expires_at <= now()`;
    await tx`delete from public.household_invitations where household_id = ${householdId} and email = ${email} and status in ('expired', 'declined', 'revoked')`;
    const [r] = await tx<InvRow[]>`
      insert into public.household_invitations (household_id, email, role, pet_scope, sitter_starts_at, sitter_expires_at, visible_sections, message,
                                                token_hash, expires_at, invited_by, last_sent_at)
      values (${householdId}, ${email}, ${input.role}, ${tx.json(scope as never)}, ${input.sitterStartsAt ?? null}, ${input.sitterExpiresAt ?? null},
              ${tx.json(input.visibleSections as never)}, ${input.message ?? null}, ${hashToken(token)}, ${expiresAt}, ${ctx.userId}, ${now()})
      returning *, null::text as inviter_name`.catch((e) => {
      if ((e as { code?: string }).code === '23505')
        throw new AppError('CONFLICT', 'There is already a pending invitation for that email.', {
          fields: { email: 'Already invited.' },
        });
      throw e;
    });
    return { ...r!, household: h.name };
  });
  await withUser(ctx, (tx) =>
    audit(tx, householdId, 'member.invited', 'invitation', row.id, null, {
      email,
      role: input.role,
    }),
  );
  const link = `${env.appBaseUrl}/invite/${token}`;
  const [me] = await withService(
    (tx) =>
      tx<
        { name: string }[]
      >`select coalesce(nullif(display_name, ''), full_name) as name from public.profiles where id = ${ctx.userId}`,
  );
  const emailSent = await sendInvitationEmail({
    email,
    household: row.household,
    inviter: me?.name || 'Someone',
    role: input.role,
    link,
    message: input.message ?? null,
    expiresAt,
  });
  return { ...invDto({ ...row, inviter_name: me?.name ?? null }), link, emailSent };
}

/** Make a fresh link (the old one stops working) and email it again. Limited to 5 resends. */
export async function resendInvitation(
  ctx: AuthContext,
  householdId: string,
  id: string,
): Promise<InvitationDto> {
  if (!(await canInvite(ctx, householdId))) throw new AppError('FORBIDDEN');
  const token = randomBytes(32).toString('base64url');
  const row = await withService(async (tx) => {
    const [r] = await tx<
      InvRow[]
    >`select * from public.household_invitations where id = ${id} and household_id = ${householdId}`;
    if (!r) throw new AppError('NOT_FOUND');
    if (r.status !== 'pending')
      throw new AppError('VALIDATION_FAILED', 'Only pending invitations can be resent.');
    if (r.resent_count >= 5)
      throw new AppError(
        'RATE_LIMITED',
        'This invitation was already resent 5 times. Revoke it and invite again.',
      );
    const expiresAt = new Date(now().getTime() + 7 * 86_400_000);
    const [u] = await tx<InvRow[]>`update public.household_invitations
        set token_hash = ${hashToken(token)}, expires_at = ${expiresAt}, resent_count = resent_count + 1, last_sent_at = ${now()}
      where id = ${id} returning *, null::text as inviter_name`;
    const [h] = await tx<
      { name: string }[]
    >`select name from public.households where id = ${householdId}`;
    return { ...u!, household: h!.name };
  });
  await withUser(ctx, (tx) => audit(tx, householdId, 'invitation.resent', 'invitation', id));
  const link = `${env.appBaseUrl}/invite/${token}`;
  const [me] = await withService(
    (tx) =>
      tx<
        { name: string }[]
      >`select coalesce(nullif(display_name, ''), full_name) as name from public.profiles where id = ${ctx.userId}`,
  );
  const emailSent = await sendInvitationEmail({
    email: row.email,
    household: row.household,
    inviter: me?.name || 'Someone',
    role: row.role,
    link,
    message: row.message,
    expiresAt: new Date(row.expires_at),
  });
  return { ...invDto({ ...row, inviter_name: me?.name ?? null }), link, emailSent };
}

export async function revokeInvitation(
  ctx: AuthContext,
  householdId: string,
  id: string,
): Promise<void> {
  if (!(await canInvite(ctx, householdId))) throw new AppError('FORBIDDEN');
  const res = await withService(
    (
      tx,
    ) => tx`update public.household_invitations set status = 'revoked', revoked_at = now(), revoked_by = ${ctx.userId}
      where id = ${id} and household_id = ${householdId} and status = 'pending'`,
  );
  if (!res.count) throw new AppError('NOT_FOUND', 'That invitation is no longer pending.');
  await withUser(ctx, (tx) => audit(tx, householdId, 'invitation.revoked', 'invitation', id));
}

async function loadByToken(token: string, byId = false) {
  if (!byId && !/^[A-Za-z0-9_-]{30,100}$/.test(token)) return null;
  if (byId && !/^[0-9a-f-]{36}$/i.test(token)) return null;
  const [r] = await withService(
    (tx) => tx<(InvRow & { household_name: string; pet_names: string[] | null })[]>`
    select i.*, h.name as household_name, coalesce(nullif(p.display_name, ''), p.full_name) as inviter_name,
           (select array_agg(pt.name order by pt.name) from public.pets pt
             where pt.id in (select (e ->> 'petId')::uuid from jsonb_array_elements(i.pet_scope) e)) as pet_names
      from public.household_invitations i
      join public.households h on h.id = i.household_id
      left join public.profiles p on p.id = i.invited_by
     where ${byId ? tx`i.id = ${token}` : tx`i.token_hash = ${hashToken(token)}`}`,
  );
  return r ?? null;
}

/** What the invited person sees before accepting. No sensitive data; works signed out. */
export async function previewInvitation(
  token: string,
  ctx: AuthContext | null,
): Promise<InvitationPreviewDto> {
  const r = await loadByToken(token);
  if (!r) throw new AppError('NOT_FOUND', 'This invitation link isn’t valid. Ask for a new one.');
  const d = invDto(r);
  return {
    householdName: r.household_name,
    inviterName: r.inviter_name,
    role: r.role,
    petNames: r.pet_names ?? [],
    message: r.message,
    sitterStartsAt: d.sitterStartsAt,
    sitterExpiresAt: d.sitterExpiresAt,
    expiresAt: d.expiresAt,
    emailMatches: ctx ? ctx.email.toLowerCase() === r.email.toLowerCase() : null,
    status: d.status,
  };
}

/** Accept: the signed-in person must use the invited email. Creates the membership and permissions. */
export async function acceptInvitation(
  ctx: AuthContext,
  ref: { token?: string; invitationId?: string },
): Promise<{ householdId: string; role: HouseholdRole }> {
  // By id is allowed only because the invited email must match the signed-in (verified) email.
  const r = ref.token
    ? await loadByToken(ref.token)
    : ref.invitationId
      ? await loadByToken(ref.invitationId, true)
      : null;
  if (!r) throw new AppError('NOT_FOUND', 'This invitation link isn’t valid. Ask for a new one.');
  const d = invDto(r);
  if (d.status === 'expired')
    throw new AppError('VALIDATION_FAILED', 'This invitation has expired. Ask for a new one.');
  if (d.status !== 'pending')
    throw new AppError('VALIDATION_FAILED', 'This invitation was already used or withdrawn.');
  if (ctx.email.toLowerCase() !== r.email.toLowerCase())
    throw new AppError(
      'FORBIDDEN',
      `This invitation is for ${r.email}. Sign in with that email address to accept it.`,
    );
  const memberId = await withService(async (tx) => {
    const [existing] = await tx<{ id: string; status: string }[]>`
      select id, status from public.household_members where household_id = ${r.household_id} and user_id = ${ctx.userId}`;
    let mid: string;
    if (existing?.status === 'active')
      throw new AppError('CONFLICT', 'You are already a member of this household.');
    if (existing) {
      await tx`update public.household_members set status = 'active', role = ${r.role}, permissions_template = ${r.role}, removed_at = null, removed_by = null,
                   invited_by = ${r.invited_by}, joined_at = now() where id = ${existing.id}`;
      mid = existing.id;
    } else {
      const [m] = await tx<{ id: string }[]>`
        insert into public.household_members (household_id, user_id, role, permissions_template, invited_by)
        values (${r.household_id}, ${ctx.userId}, ${r.role}, ${r.role}, ${r.invited_by}) returning id`;
      mid = m!.id;
    }
    for (const s of r.pet_scope ?? []) {
      const flags = normalizePermissions({ ...ROLE_TEMPLATES[r.role], ...s.permissions });
      await tx`insert into public.pet_permissions ${tx({ household_id: r.household_id, pet_id: s.petId, member_id: mid, ...flagCols(flags) })}
               on conflict (pet_id, member_id) do update set ${tx(flagCols(flags))}`;
    }
    if (r.role === 'sitter' && r.sitter_starts_at && r.sitter_expires_at) {
      const [sa] = await tx<{ id: string }[]>`
        insert into public.sitter_access (household_id, member_id, starts_at, expires_at, visible_sections, created_by)
        values (${r.household_id}, ${mid}, ${r.sitter_starts_at}, ${r.sitter_expires_at}, ${tx.json(r.visible_sections as never)}, ${r.invited_by}) returning id`;
      await tx`insert into public.sitter_instructions (household_id, sitter_access_id, pet_ids, created_by)
               values (${r.household_id}, ${sa!.id}, ${(r.pet_scope ?? []).map((s) => s.petId)}, ${r.invited_by})`;
    }
    await tx`update public.household_invitations set status = 'accepted', accepted_by = ${ctx.userId}, accepted_at = now() where id = ${r.id}`;
    return mid;
  });
  await withUser(ctx, (tx) =>
    audit(tx, r.household_id, 'member.joined', 'member', memberId, null, { role: r.role }),
  );
  if (r.invited_by)
    await notifyUser(r.invited_by, {
      householdId: r.household_id,
      category: 'household_invitation',
      title: `${r.email} joined ${r.household_name}`,
      body: `They accepted your invitation as a ${ROLE_LABELS[r.role].toLowerCase()}.`,
      deepLink: '/family',
      entityType: 'member',
      entityId: memberId,
      dedupeKey: `invitation:${r.id}:accepted`,
    });
  return { householdId: r.household_id, role: r.role };
}

export async function declineInvitation(
  ctx: AuthContext,
  ref: { token?: string; invitationId?: string },
): Promise<void> {
  const r = ref.token
    ? await loadByToken(ref.token)
    : ref.invitationId
      ? await loadByToken(ref.invitationId, true)
      : null;
  if (!r || r.status !== 'pending')
    throw new AppError('NOT_FOUND', 'This invitation isn’t pending.');
  if (ctx.email.toLowerCase() !== r.email.toLowerCase())
    throw new AppError('FORBIDDEN', `This invitation is for ${r.email}.`);
  await withService(
    (tx) =>
      tx`update public.household_invitations set status = 'declined', declined_at = now() where id = ${r.id}`,
  );
  if (r.invited_by)
    await notifyUser(r.invited_by, {
      householdId: r.household_id,
      category: 'household_invitation',
      title: `${r.email} declined your invitation`,
      body: 'You can invite someone else from Family & Caregivers.',
      deepLink: '/family',
      dedupeKey: `invitation:${r.id}:declined`,
    });
}

/** Invitations waiting for the signed-in person (by their verified email). */
export async function myPendingInvitations(ctx: AuthContext): Promise<
  {
    id: string;
    householdName: string;
    inviterName: string | null;
    role: InvitationDto['role'];
    expiresAt: string;
  }[]
> {
  const rows = await withService(
    (tx) => tx<
      {
        id: string;
        household_name: string;
        inviter_name: string | null;
        role: InvitationDto['role'];
        expires_at: Date;
      }[]
    >`
    select i.id, h.name as household_name, coalesce(nullif(p.display_name, ''), p.full_name) as inviter_name, i.role, i.expires_at
      from public.household_invitations i join public.households h on h.id = i.household_id
      left join public.profiles p on p.id = i.invited_by
     where i.email = ${ctx.email} and i.status = 'pending' and i.expires_at > now()`,
  );
  return rows.map((r) => ({
    id: r.id,
    householdName: r.household_name,
    inviterName: r.inviter_name,
    role: r.role,
    expiresAt: new Date(r.expires_at).toISOString(),
  }));
}
