import 'server-only';
import {
  AppError,
  addMonths,
  forecastByMonth,
  monthKey,
  monthlyAverage,
  monthsBetween,
  premiumToFrequency,
  type ForecastDto,
  type ForecastFrequency,
  type ForecastItemDto,
  type ForecastSource,
  type ForecastSuggestionDto,
  type PremiumInterval,
  type SystemCategorySlug,
  type forecastCreateSchema,
  type forecastItemCreateSchema,
  type forecastItemUpdateSchema,
  type forecastUpdateSchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser, type Tx } from '../db';
import { dateStr, iso, moneyHousehold, requireFeature, requireMoney } from './money-common';

/**
 * Cost forecast (M19): planned costs the owner can see, change and remove. PawPilot only
 * suggests costs it can trace to something real (a premium you entered, a repeating expense, an
 * estimate you saved); anything whose price it doesn't know is offered with the amount left blank.
 */
const FORECAST_MSG = 'The cost forecast is part of the Plus and Family plans.';

type FRow = {
  id: string;
  household_id: string;
  name: string;
  pet_id: string | null;
  horizon_months: number;
  can_edit: boolean;
  updated_at: Date;
};
type IRow = {
  id: string;
  pet_id: string | null;
  pet_name: string | null;
  category_id: string;
  category_name: string;
  label: string;
  amount_cents: string;
  frequency: ForecastFrequency;
  starts_on: Date;
  ends_on: Date | null;
  source: ForecastSource;
  source_id: string | null;
  notes: string | null;
};

async function build(tx: Tx, f: FRow): Promise<ForecastDto> {
  const items = await tx<IRow[]>`
    select i.id, i.pet_id, p.name as pet_name, i.category_id, c.name as category_name, i.label, i.amount_cents,
           i.frequency, i.starts_on, i.ends_on, i.source, i.source_id, i.notes
      from public.cost_forecast_items i join public.expense_categories c on c.id = i.category_id
      left join public.pets p on p.id = i.pet_id
     where i.forecast_id = ${f.id} order by c.sort_order, i.label`;
  const startMonth = monthKey(now().toISOString().slice(0, 10));
  const months = monthsBetween(startMonth, addMonths(startMonth, f.horizon_months - 1));
  const dtoItems: ForecastItemDto[] = items.map((i) => ({
    id: i.id,
    petId: i.pet_id,
    petName: i.pet_name,
    categoryId: i.category_id,
    categoryName: i.category_name,
    label: i.label,
    amountCents: Number(i.amount_cents),
    frequency: i.frequency,
    startsOn: dateStr(i.starts_on)!,
    endsOn: dateStr(i.ends_on),
    source: i.source,
    sourceId: i.source_id,
    notes: i.notes,
    monthlyAverageCents: monthlyAverage({
      amountCents: Number(i.amount_cents),
      frequency: i.frequency,
    }),
  }));
  const perItem = dtoItems.map((i) => forecastByMonth(i, months));
  const est = months.map((_, m) => perItem.reduce((a, arr) => a + arr[m]!, 0));
  // Actual paid spending for months already under way (this month so far).
  const actual = await tx<{ month: string; cents: string }[]>`
    select to_char(spent_on, 'YYYY-MM') as month, sum(amount_cents) as cents from public.expenses
     where household_id = ${f.household_id} and kind = 'actual' and currency = 'USD'
       ${f.pet_id ? tx`and pet_id = ${f.pet_id}` : tx``}
       and spent_on >= ${`${startMonth}-01`} group by 1`;
  const byCat = new Map<
    string,
    { categoryId: string; categoryName: string; estimatedCents: number }
  >();
  dtoItems.forEach((i, idx) => {
    const c = byCat.get(i.categoryId) ?? {
      categoryId: i.categoryId,
      categoryName: i.categoryName,
      estimatedCents: 0,
    };
    c.estimatedCents += perItem[idx]!.reduce((a, b) => a + b, 0);
    byCat.set(i.categoryId, c);
  });
  const total = est.reduce((a, b) => a + b, 0);
  const year = months.slice(0, 12).reduce((_, __, m) => _ + est[m]!, 0);
  return {
    id: f.id,
    name: f.name,
    petId: f.pet_id,
    horizonMonths: f.horizon_months,
    startMonth,
    items: dtoItems,
    months: months.map((m, i) => ({
      month: m,
      estimatedCents: est[i]!,
      actualCents: m <= startMonth ? Number(actual.find((a) => a.month === m)?.cents ?? 0) : null,
    })),
    estimatedTotalCents: total,
    estimatedMonthlyAverageCents: Math.round(total / months.length),
    estimatedYearlyCents: months.length >= 12 ? year : Math.round((total / months.length) * 12),
    byCategory: [...byCat.values()].sort((a, b) => b.estimatedCents - a.estimatedCents),
    canEdit: f.can_edit,
    updatedAt: iso(f.updated_at)!,
  };
}

const F_SELECT = (tx: Tx) => tx`
  f.id, f.household_id, f.name, f.pet_id, f.horizon_months, f.updated_at,
  public.pp_can_money(f.household_id, f.pet_id, 'manage_expenses') as can_edit from public.cost_forecasts f`;

export async function listForecasts(
  ctx: AuthContext,
  householdId?: string,
): Promise<ForecastDto[]> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    const rows = await tx<
      FRow[]
    >`select ${F_SELECT(tx)} where f.household_id = ${h.id} order by f.created_at`;
    return Promise.all(rows.map((r) => build(tx, r)));
  });
}

async function oneForecast(tx: Tx, id: string): Promise<ForecastDto> {
  const [r] = await tx<FRow[]>`select ${F_SELECT(tx)} where f.id = ${id}`;
  if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that forecast.');
  return build(tx, r);
}
export const getForecast = (ctx: AuthContext, id: string) =>
  withUser(ctx, (tx) => oneForecast(tx, id));

async function categoryBySlug(tx: Tx, slug: SystemCategorySlug): Promise<string> {
  const [c] = await tx<
    { id: string }[]
  >`select id from public.expense_categories where household_id is null and slug = ${slug}`;
  return c!.id;
}

/** What PawPilot can suggest from your own records. */
async function suggestionsTx(
  tx: Tx,
  householdId: string,
  petId: string | null,
): Promise<ForecastSuggestionDto[]> {
  const today = now().toISOString().slice(0, 10);
  const out: ForecastSuggestionDto[] = [];
  const petFilter = (col: string) => (petId ? tx`and ${tx(col)} = ${petId}` : tx``);
  const policies = await tx<
    {
      id: string;
      pet_id: string;
      pet_name: string;
      insurer_name: string;
      premium_cents: string;
      premium_interval: PremiumInterval;
      start_date: Date | null;
    }[]
  >`
    select ip.id, ip.pet_id, p.name as pet_name, ip.insurer_name, ip.premium_cents, ip.premium_interval, ip.start_date
      from public.insurance_policies ip join public.pets p on p.id = ip.pet_id
     where ip.household_id = ${householdId} and ip.status = 'active' and ip.premium_cents is not null ${petFilter('ip.pet_id')}`;
  for (const p of policies)
    out.push({
      key: `insurance:${p.id}`,
      source: 'insurance_premium',
      sourceId: p.id,
      petId: p.pet_id,
      petName: p.pet_name,
      categorySlug: 'insurance_premiums',
      label: `${p.insurer_name} premium`,
      amountCents: Number(p.premium_cents),
      frequency: premiumToFrequency(p.premium_interval),
      startsOn: today,
      why: 'From the premium on your insurance policy.',
    });
  const meds = await tx<{ id: string; pet_id: string; pet_name: string; name: string }[]>`
    select m.id, m.pet_id, p.name as pet_name, m.name from public.medications m join public.pets p on p.id = m.pet_id
     where m.household_id = ${householdId} and m.status = 'active' and (m.end_date is null or m.end_date >= ${today}) ${petFilter('m.pet_id')}`;
  for (const m of meds)
    out.push({
      key: `medication:${m.id}`,
      source: 'medication',
      sourceId: m.id,
      petId: m.pet_id,
      petName: m.pet_name,
      categorySlug: 'medication',
      label: m.name,
      amountCents: null,
      frequency: 'monthly',
      startsOn: today,
      why: 'An ongoing medication. Enter what a refill costs you.',
    });
  const prev = await tx<
    { id: string; pet_id: string; pet_name: string; title: string; next_due_on: Date }[]
  >`
    select pc.id, pc.pet_id, p.name as pet_name, pc.title, pc.next_due_on from public.preventive_care pc join public.pets p on p.id = pc.pet_id
     where pc.household_id = ${householdId} and pc.active and pc.next_due_on between ${today} and (${today}::date + interval '12 months')::date ${petFilter('pc.pet_id')}`;
  for (const v of prev)
    out.push({
      key: `preventive:${v.id}`,
      source: 'preventive_care',
      sourceId: v.id,
      petId: v.pet_id,
      petName: v.pet_name,
      categorySlug: 'preventive_care',
      label: v.title,
      amountCents: null,
      frequency: 'once',
      startsOn: dateStr(v.next_due_on)!,
      why: 'Due within the next year. Enter what it usually costs.',
    });
  const vax = await tx<
    { id: string; pet_id: string; pet_name: string; vaccine_name: string; next_due_on: Date }[]
  >`
    select v.id, v.pet_id, p.name as pet_name, v.vaccine_name, v.next_due_on from public.vaccinations v join public.pets p on p.id = v.pet_id
     where v.household_id = ${householdId} and v.next_due_on between ${today} and (${today}::date + interval '12 months')::date ${petFilter('v.pet_id')}`;
  for (const v of vax)
    out.push({
      key: `vaccination:${v.id}`,
      source: 'preventive_care',
      sourceId: v.id,
      petId: v.pet_id,
      petName: v.pet_name,
      categorySlug: 'preventive_care',
      label: `${v.vaccine_name} vaccination`,
      amountCents: null,
      frequency: 'once',
      startsOn: dateStr(v.next_due_on)!,
      why: 'Due within the next year. Enter what it usually costs.',
    });
  // Repeating expenses: same category + provider in at least 3 of the last 6 months.
  const rep = await tx<
    {
      slug: SystemCategorySlug | string;
      category_name: string;
      provider: string | null;
      pet_id: string | null;
      pet_name: string | null;
      months: number;
      avg: string;
    }[]
  >`
    select c.slug, c.name as category_name, e.provider, e.pet_id, p.name as pet_name,
           count(distinct to_char(e.spent_on, 'YYYY-MM'))::int as months,
           round(sum(e.amount_cents)::numeric / count(distinct to_char(e.spent_on, 'YYYY-MM'))) as avg
      from public.expenses e join public.expense_categories c on c.id = e.category_id left join public.pets p on p.id = e.pet_id
     where e.household_id = ${householdId} and e.kind = 'actual' and e.currency = 'USD'
       and e.spent_on >= (${today}::date - interval '6 months')::date ${petFilter('e.pet_id')}
     group by 1, 2, 3, 4, 5 having count(distinct to_char(e.spent_on, 'YYYY-MM')) >= 3`;
  for (const r of rep)
    out.push({
      key: `repeat:${r.slug}:${r.provider ?? ''}:${r.pet_id ?? 'shared'}`,
      source: 'recurring_expense',
      sourceId: null,
      petId: r.pet_id,
      petName: r.pet_name,
      categorySlug: (r.slug as SystemCategorySlug) ?? 'other',
      label: [r.category_name, r.provider].filter(Boolean).join(' — '),
      amountCents: Number(r.avg),
      frequency: 'monthly',
      startsOn: today,
      why: `You paid this in ${r.months} of the last 6 months; this is your monthly average.`,
    });
  const upcoming = await tx<
    {
      id: string;
      pet_id: string | null;
      pet_name: string | null;
      slug: string;
      description: string | null;
      provider: string | null;
      amount_cents: string;
      spent_on: Date;
    }[]
  >`
    select e.id, e.pet_id, p.name as pet_name, c.slug, e.description, e.provider, e.amount_cents, e.spent_on
      from public.expenses e join public.expense_categories c on c.id = e.category_id left join public.pets p on p.id = e.pet_id
     where e.household_id = ${householdId} and e.kind = 'estimated' and e.spent_on >= ${today} ${petFilter('e.pet_id')}`;
  for (const u of upcoming)
    out.push({
      key: `estimated:${u.id}`,
      source: 'known_upcoming',
      sourceId: u.id,
      petId: u.pet_id,
      petName: u.pet_name,
      categorySlug: (u.slug as SystemCategorySlug) ?? 'other',
      label: u.description || u.provider || 'Planned cost',
      amountCents: Number(u.amount_cents),
      frequency: 'once',
      startsOn: dateStr(u.spent_on)!,
      why: 'An estimated expense you saved.',
    });
  // Leave out what's already in the forecast is done by the caller.
  return out.filter((s) => s.categorySlug);
}

export async function forecastSuggestions(
  ctx: AuthContext,
  forecastId: string,
): Promise<ForecastSuggestionDto[]> {
  return withUser(ctx, async (tx) => {
    const f = await oneForecast(tx, forecastId);
    const [r] = await tx<
      { household_id: string }[]
    >`select household_id from public.cost_forecasts where id = ${forecastId}`;
    const all = await suggestionsTx(tx, r!.household_id, f.petId);
    const have = new Set(f.items.map((i) => `${i.source}:${i.sourceId ?? i.label}`));
    return all.filter((s) => !have.has(`${s.source}:${s.sourceId ?? s.label}`));
  });
}

export async function createForecast(
  ctx: AuthContext,
  input: z.output<typeof forecastCreateSchema>,
  householdId?: string,
): Promise<ForecastDto> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx, householdId);
    await requireFeature(tx, h.id, 'expenses', FORECAST_MSG);
    await requireMoney(tx, h.id, input.petId ?? null, 'manage_expenses');
    const [f] = await tx<{ id: string }[]>`
      insert into public.cost_forecasts (household_id, pet_id, name, horizon_months)
      values (${h.id}, ${input.petId ?? null}, ${input.name}, ${input.horizonMonths}) returning id`;
    if (input.prefill)
      for (const s of await suggestionsTx(tx, h.id, input.petId ?? null))
        if (s.amountCents != null)
          await tx`insert into public.cost_forecast_items ${tx({
            household_id: h.id,
            forecast_id: f!.id,
            pet_id: s.petId,
            category_id: await categoryBySlug(
              tx,
              (s.categorySlug as SystemCategorySlug) || 'other',
            ),
            label: s.label.slice(0, 120),
            amount_cents: s.amountCents,
            frequency: s.frequency,
            starts_on: s.startsOn,
            source: s.source,
            source_id: s.sourceId,
          })}`;
    return oneForecast(tx, f!.id);
  });
}

export async function updateForecast(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof forecastUpdateSchema>,
): Promise<ForecastDto> {
  return withUser(ctx, async (tx) => {
    const cols: Record<string, unknown> = {};
    if (input.name !== undefined) cols.name = input.name;
    if (input.horizonMonths !== undefined) cols.horizon_months = input.horizonMonths;
    if (Object.keys(cols).length) {
      const r =
        await tx`update public.cost_forecasts set ${tx(cols)} where id = ${id} returning id`;
      if (!r.length) throw new AppError('NOT_FOUND');
    }
    return oneForecast(tx, id);
  });
}

export async function deleteForecast(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const r = await tx`delete from public.cost_forecasts where id = ${id} returning id`;
    if (!r.length) throw new AppError('NOT_FOUND');
  });
}

export async function addForecastItem(
  ctx: AuthContext,
  forecastId: string,
  input: z.output<typeof forecastItemCreateSchema>,
): Promise<ForecastDto> {
  return withUser(ctx, async (tx) => {
    const f = await oneForecast(tx, forecastId);
    if (!f.canEdit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this forecast.');
    const [r] = await tx<
      { household_id: string }[]
    >`select household_id from public.cost_forecasts where id = ${forecastId}`;
    await tx`insert into public.cost_forecast_items ${tx({
      household_id: r!.household_id,
      forecast_id: forecastId,
      pet_id: input.petId,
      category_id: input.categoryId,
      label: input.label,
      amount_cents: input.amountCents,
      frequency: input.frequency,
      starts_on: input.startsOn,
      ends_on: input.endsOn ?? null,
      source: input.source,
      source_id: input.sourceId ?? null,
      notes: input.notes,
    })}`;
    return oneForecast(tx, forecastId);
  });
}

export async function updateForecastItem(
  ctx: AuthContext,
  itemId: string,
  input: z.output<typeof forecastItemUpdateSchema>,
): Promise<ForecastDto> {
  return withUser(ctx, async (tx) => {
    const map: [keyof typeof input, string][] = [
      ['petId', 'pet_id'],
      ['categoryId', 'category_id'],
      ['label', 'label'],
      ['amountCents', 'amount_cents'],
      ['frequency', 'frequency'],
      ['startsOn', 'starts_on'],
      ['endsOn', 'ends_on'],
      ['notes', 'notes'],
    ];
    const cols: Record<string, unknown> = {};
    for (const [k, c] of map) if (input[k] !== undefined) cols[c] = input[k] ?? null;
    const [r] = Object.keys(cols).length
      ? await tx<
          { forecast_id: string }[]
        >`update public.cost_forecast_items set ${tx(cols)} where id = ${itemId} returning forecast_id`
      : await tx<
          { forecast_id: string }[]
        >`select forecast_id from public.cost_forecast_items where id = ${itemId}`;
    if (!r) throw new AppError('NOT_FOUND');
    return oneForecast(tx, r.forecast_id);
  });
}

export async function deleteForecastItem(ctx: AuthContext, itemId: string): Promise<ForecastDto> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<
      { forecast_id: string }[]
    >`delete from public.cost_forecast_items where id = ${itemId} returning forecast_id`;
    if (!r) throw new AppError('NOT_FOUND');
    return oneForecast(tx, r.forecast_id);
  });
}
