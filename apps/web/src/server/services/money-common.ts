import 'server-only';
import { AppError, type HouseholdRole } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import type { Tx } from '../db';

/** The household a money action applies to (the one asked for, or the person's own first). */
export async function moneyHousehold(
  tx: Tx,
  ctx: AuthContext,
  householdId?: string | null,
): Promise<{ id: string; role: HouseholdRole; timezone: string; plan: string }> {
  const [h] = await tx<{ id: string; role: HouseholdRole; timezone: string; plan: string }[]>`
    select m.household_id as id, m.role, h.timezone, coalesce(s.plan_code, 'free') as plan
      from public.household_members m
      join public.households h on h.id = m.household_id
      left join public.subscriptions s on s.household_id = m.household_id
     where m.user_id = ${ctx.userId} and m.status = 'active'
       ${householdId ? tx`and m.household_id = ${householdId}` : tx``}
     order by (m.role = 'owner') desc, m.joined_at
     limit 1`;
  if (!h)
    throw householdId
      ? new AppError('NOT_FOUND')
      : new AppError('FORBIDDEN', 'You need to create a household first.');
  return h;
}

/** Can this person change money records for this pet (or, with null, household-wide ones)? */
export async function canMoney(
  tx: Tx,
  householdId: string,
  petId: string | null,
  perm: 'view_expenses' | 'manage_expenses' | 'view_insurance',
): Promise<boolean> {
  const [r] = await tx<
    { ok: boolean }[]
  >`select public.pp_can_money(${householdId}, ${petId}, ${perm}) as ok`;
  return Boolean(r?.ok);
}

export async function requireMoney(
  tx: Tx,
  householdId: string,
  petId: string | null,
  perm: 'view_expenses' | 'manage_expenses' | 'view_insurance',
): Promise<void> {
  if (!(await canMoney(tx, householdId, petId, perm)))
    throw new AppError(
      'FORBIDDEN',
      perm === 'view_insurance'
        ? 'You don’t have permission to see insurance for this pet.'
        : 'You don’t have permission to manage expenses for this pet.',
    );
}

/** Plan feature check with the same plain sentence the database would use. */
export async function requireFeature(
  tx: Tx,
  householdId: string,
  feature: string,
  message: string,
) {
  const [r] = await tx<
    { ok: boolean }[]
  >`select public.pp_plan_feature(${householdId}, ${feature}) as ok`;
  if (!r?.ok) throw new AppError('PLAN_REQUIRED', message, { details: { limit: feature } });
}

export async function planFeature(tx: Tx, householdId: string, feature: string): Promise<boolean> {
  const [r] = await tx<
    { ok: boolean }[]
  >`select public.pp_plan_feature(${householdId}, ${feature}) as ok`;
  return Boolean(r?.ok);
}

/** The pet must exist in this household and be visible to the person. */
export async function petIn(
  tx: Tx,
  householdId: string,
  petId: string,
): Promise<{ id: string; name: string }> {
  const [p] = await tx<{ id: string; name: string }[]>`
    select id, name from public.pets where id = ${petId} and household_id = ${householdId}`;
  if (!p) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
  return p;
}

/** Documents the person may see, checked one by one (RLS does the checking). */
export async function visibleDocuments(
  tx: Tx,
  ids: string[],
): Promise<
  Map<
    string,
    {
      id: string;
      pet_id: string;
      title: string;
      mime_type: string;
      document_type: string | null;
      document_date: string | null;
      page_count: number | null;
      storage_path: string;
    }
  >
> {
  if (!ids.length) return new Map();
  const rows = await tx<
    {
      id: string;
      pet_id: string;
      title: string;
      mime_type: string;
      document_type: string | null;
      document_date: string | null;
      page_count: number | null;
      storage_path: string;
    }[]
  >`select id, pet_id, title, mime_type, document_type::text, document_date::text, page_count, storage_path
      from public.pet_documents where id = any(${ids}) and archived_at is null`;
  return new Map(rows.map((r) => [r.id, r]));
}

export const iso = (v: Date | string | null | undefined): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : new Date(v).toISOString();
export const dateStr = (v: Date | string | null | undefined): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
export const num = (v: unknown): number | null => (v == null ? null : Number(v));

/** Dollars from an extraction (may be negative for discounts) → whole cents. */
export const dollarsToCents = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) : null;
};
