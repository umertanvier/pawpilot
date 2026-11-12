import 'server-only';
import { AppError, type AccountDeletionInput } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { withService, withUser } from '../db';
import { audit } from './audit';

/** Sensitive actions require a fresh identity check within this window (SECURITY_PLAN.md §2). */
export const REAUTH_WINDOW_MS = 10 * 60 * 1000;

export async function markReauthenticated(ctx: AuthContext): Promise<void> {
  // last_reauth_at is server-managed (users have no UPDATE grant on it), so use the service path.
  await withService(async (tx) => {
    await tx`update public.profiles set last_reauth_at = now() where id = ${ctx.userId}`;
  });
  await withUser(ctx, (tx) => audit(tx, null, 'account.reauthenticated', 'profile', ctx.userId));
}

export async function requireRecentReauth(ctx: AuthContext): Promise<void> {
  const [row] = await withUser(
    ctx,
    (tx) =>
      tx<
        { last_reauth_at: Date | null }[]
      >`select last_reauth_at from public.profiles where id = ${ctx.userId}`,
  );
  const at = row?.last_reauth_at ? new Date(row.last_reauth_at).getTime() : 0;
  if (Date.now() - at > REAUTH_WINDOW_MS) throw new AppError('REAUTH_REQUIRED');
}

export interface DeletionResult {
  scheduledPurgeAt: string;
}

/**
 * Request account deletion: re-auth required → household decisions validated →
 * account deactivated immediately → purge after a 7-day cancellable grace period.
 */
export async function requestAccountDeletion(
  ctx: AuthContext,
  input: AccountDeletionInput,
): Promise<DeletionResult> {
  await requireRecentReauth(ctx);

  return withService(async (tx) => {
    const owned = await tx<{ id: string; name: string; other_members: number }[]>`
      select h.id, h.name,
             (select count(*)::int from public.household_members m
               where m.household_id = h.id and m.status = 'active' and m.user_id <> ${ctx.userId}) as other_members
      from public.households h where h.owner_id = ${ctx.userId}`;

    for (const h of owned) {
      if (h.other_members === 0) continue;
      const decision = input.householdActions.find((a) => a.householdId === h.id);
      if (!decision) {
        throw new AppError(
          'VALIDATION_FAILED',
          `“${h.name}” has other members. Choose whether to delete it or transfer it to someone else first.`,
          { details: { householdId: h.id } },
        );
      }
      if (decision.action === 'transfer') {
        // Ownership transfer UI arrives with household management (Phase 5).
        throw new AppError(
          'VALIDATION_FAILED',
          'Transferring a household is not available yet. Please choose to delete it, or remove other members first.',
        );
      }
    }

    const [req] = await tx<{ scheduled_purge_at: Date }[]>`
      insert into public.account_deletion_requests (user_id, household_actions)
      values (${ctx.userId}, ${tx.json(input.householdActions as never)})
      on conflict (user_id) where cancelled_at is null and completed_at is null
      do update set household_actions = excluded.household_actions
      returning scheduled_purge_at`;
    await tx`update public.profiles set deactivated_at = now() where id = ${ctx.userId}`;
    await tx`update public.households set deletion_scheduled_at = ${req!.scheduled_purge_at}
             where owner_id = ${ctx.userId}`;
    await tx`insert into public.audit_logs (household_id, actor_id, actor_label, action, entity_type, entity_id)
             values (null, ${ctx.userId}, 'Account holder', 'account.deletion_requested', 'profile', ${ctx.userId})`;
    return { scheduledPurgeAt: new Date(req!.scheduled_purge_at).toISOString() };
  });
}

export async function cancelAccountDeletion(ctx: AuthContext): Promise<void> {
  await withService(async (tx) => {
    const rows = await tx`update public.account_deletion_requests set cancelled_at = now()
                          where user_id = ${ctx.userId} and cancelled_at is null and completed_at is null
                          returning id`;
    if (rows.length === 0)
      throw new AppError('NOT_FOUND', 'There is no pending deletion to cancel.');
    await tx`update public.profiles set deactivated_at = null where id = ${ctx.userId}`;
    await tx`update public.households set deletion_scheduled_at = null where owner_id = ${ctx.userId}`;
    await tx`insert into public.audit_logs (household_id, actor_id, actor_label, action, entity_type, entity_id)
             values (null, ${ctx.userId}, 'Account holder', 'account.deletion_cancelled', 'profile', ${ctx.userId})`;
  });
}
