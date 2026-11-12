import 'server-only';
import { AppError, type CreateHouseholdInput } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { withUser } from '../db';
import { audit } from './audit';

export async function createHousehold(
  ctx: AuthContext,
  input: CreateHouseholdInput,
): Promise<{ id: string }> {
  return withUser(ctx, async (tx) => {
    const [row] = await tx<
      { id: string }[]
    >`select public.create_household(${input.name}, ${input.timezone}) as id`;
    // Onboarding step 1 ("create account") is complete once the household exists.
    await tx`update public.profiles
             set onboarding_state = onboarding_state || '{"account":"done"}'::jsonb
             where id = ${ctx.userId}`;
    return { id: row!.id };
  });
}

/** Owner-only (enforced by RLS: non-owners update zero rows → NOT_FOUND). */
export async function renameHousehold(
  ctx: AuthContext,
  id: string,
  input: Partial<CreateHouseholdInput>,
): Promise<{ id: string; name: string; timezone: string }> {
  return withUser(ctx, async (tx) => {
    const cols: Record<string, unknown> = {};
    if (input.name !== undefined) cols.name = input.name;
    if (input.timezone !== undefined) cols.timezone = input.timezone;
    const keys = Object.keys(cols);
    const [row] = await tx<{ id: string; name: string; timezone: string }[]>`
      update public.households set ${tx(cols, keys)} where id = ${id} returning id, name, timezone`;
    if (!row) throw new AppError('NOT_FOUND');
    await audit(tx, id, 'household.updated', 'household', id, null, { changed_fields: keys });
    return row;
  });
}
