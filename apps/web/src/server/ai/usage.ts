import 'server-only';
import { AppError } from '@pawpilot/shared';
import { withService } from '../db';
import { env } from '../env';
import type { Usage } from './provider';

/**
 * AI cost control (SERVICES_AND_COSTS.md §3.4):
 *  • every AI call is logged with token counts and an estimated cost (never the content),
 *  • a site-wide daily and monthly spending cut-off pauses AI before costs run away,
 *  • each household has monthly allowances from its plan (Free: 3 document reads, 10 questions).
 */

/** USD per 1M tokens [input, output]. Unknown models are priced high on purpose. */
const PRICES: Record<string, [number, number]> = {
  'gpt-6-luna': [0.1, 0.5],
  'gpt-6.1-terra': [1, 5],
  'gpt-6.1-sol': [2, 10],
  'gpt-6-sol': [2, 10],
  'gpt-6-astra': [10, 50],
  'text-embedding-3-small': [0.02, 0],
  'text-embedding-3-large': [0.13, 0],
};
const FALLBACK: [number, number] = [10, 50];

export function estimateCostUsd(model: string, u: Usage): number {
  const key = Object.keys(PRICES)
    .sort((a, b) => b.length - a.length)
    .find((k) => model === k || model.startsWith(`${k}-`));
  const [pin, pout] = key ? PRICES[key]! : FALLBACK;
  return Math.round(((u.inputTokens * pin + u.outputTokens * pout) / 1_000_000) * 1e6) / 1e6;
}

export type AiFeature = 'classify' | 'extract' | 'assistant' | 'embedding' | 'bill_explain';
export type AiStatus = 'ok' | 'error' | 'refused' | 'blocked_budget' | 'blocked_quota';

export async function logAiUsage(entry: {
  householdId: string | null;
  userId: string | null;
  feature: AiFeature;
  model: string;
  usage?: Usage;
  latencyMs?: number;
  status: AiStatus;
  documentId?: string | null;
}): Promise<number> {
  const raw = entry.usage ?? { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
  const u = {
    inputTokens: Math.round(raw.inputTokens) || 0,
    outputTokens: Math.round(raw.outputTokens) || 0,
    cachedTokens: Math.round(raw.cachedTokens) || 0,
  };
  const cost = entry.usage ? estimateCostUsd(entry.model, u) : 0;
  await withService(
    (tx) => tx`
      insert into public.ai_usage_logs (household_id, user_id, feature, model, input_tokens, output_tokens,
        cached_tokens, cost_estimate_usd, latency_ms, status, document_id)
      values (${entry.householdId}, ${entry.userId}, ${entry.feature}, ${entry.model}, ${u.inputTokens},
        ${u.outputTokens}, ${u.cachedTokens}, ${cost}, ${entry.latencyMs ?? null}, ${entry.status},
        ${entry.documentId ?? null})`,
  );
  return cost;
}

export const BUDGET_MESSAGE =
  'PawPilot’s AI is taking a short break because of high demand. Your documents are safe and will be read automatically later.';

/** Site-wide spending cut-off. Throws when today's or this month's spend is at the limit. */
export async function assertWithinBudget(): Promise<void> {
  const [row] = await withService(
    (tx) => tx<{ today: string; month: string }[]>`
      select coalesce(sum(cost_estimate_usd) filter (where created_at >= date_trunc('day', now())), 0)::text as today,
             coalesce(sum(cost_estimate_usd), 0)::text as month
        from public.ai_usage_logs
       where created_at >= date_trunc('month', now())`,
  );
  if (
    Number(row!.today) >= env.aiDailySpendLimitUsd ||
    Number(row!.month) >= env.aiMonthlySpendLimitUsd
  )
    throw new AppError('UPSTREAM_UNAVAILABLE', BUDGET_MESSAGE, { details: { reason: 'budget' } });
}

type Metric = 'ai_extractions' | 'ai_messages';
const LIMIT_KEY: Record<Metric, string> = {
  ai_extractions: 'aiExtractionsPerMonth',
  ai_messages: 'aiMessagesPerMonth',
};

export function nextMonthStart(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return d.toISOString().slice(0, 10);
}

/** Use one unit of the household's monthly allowance, or explain that it's used up. */
export async function consumeQuota(householdId: string, metric: Metric): Promise<void> {
  const ok = await withService(async (tx) => {
    const [r] = await tx<{ ok: boolean; lim: string | null }[]>`
      select public.pp_consume_quota(${householdId}, ${metric},
               coalesce(public.pp_plan_limit(${householdId}, ${LIMIT_KEY[metric]}), 0)::int) as ok,
             public.pp_plan_limit(${householdId}, ${LIMIT_KEY[metric]})::text as lim`;
    return r!;
  });
  if (!ok.ok) {
    const what = metric === 'ai_extractions' ? 'document reads' : 'assistant questions';
    const reset = new Date(`${nextMonthStart()}T00:00:00Z`).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
    throw new AppError(
      'QUOTA_EXCEEDED',
      `You’ve used all ${ok.lim ?? 0} AI ${what} included in your plan this month. They reset on ${reset}.`,
      { details: { metric } },
    );
  }
}

export async function refundQuota(householdId: string, metric: Metric): Promise<void> {
  await withService((tx) => tx`select public.pp_refund_quota(${householdId}, ${metric})`);
}
