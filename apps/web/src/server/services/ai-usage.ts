import 'server-only';
import { AppError, PLANS, type AiUsageDto, type PlanCode } from '@pawpilot/shared';
import { nextMonthStart } from '../ai/usage';
import type { AuthContext } from '../auth';
import { withUser } from '../db';

/** This month's AI allowance and storage use for the person's household. */
export async function getAiUsage(ctx: AuthContext): Promise<AiUsageDto> {
  return withUser(ctx, async (tx) => {
    const [h] = await tx<
      {
        id: string;
        plan: PlanCode;
        ext_lim: string;
        msg_lim: string;
        storage_lim: string;
        ext_used: number;
        msg_used: number;
        storage_used: string;
      }[]
    >`
      select m.household_id as id, public.pp_household_plan(m.household_id) as plan,
             public.pp_plan_limit(m.household_id, 'aiExtractionsPerMonth')::text as ext_lim,
             public.pp_plan_limit(m.household_id, 'aiMessagesPerMonth')::text as msg_lim,
             public.pp_plan_limit(m.household_id, 'storageBytes')::text as storage_lim,
             coalesce((select used from public.usage_counters u where u.household_id = m.household_id
                        and u.metric = 'ai_extractions' and u.period_month = date_trunc('month', now() at time zone 'utc')::date), 0) as ext_used,
             coalesce((select used from public.usage_counters u where u.household_id = m.household_id
                        and u.metric = 'ai_messages' and u.period_month = date_trunc('month', now() at time zone 'utc')::date), 0) as msg_used,
             (select coalesce(sum(size_bytes), 0)::text from public.pet_documents d where d.household_id = m.household_id) as storage_used
        from public.household_members m
       where m.user_id = ${ctx.userId} and m.status = 'active'
       order by (m.role = 'owner') desc limit 1`;
    if (!h) throw new AppError('FORBIDDEN', 'Set up your household first.');
    return {
      plan: PLANS[h.plan].name,
      extractions: { used: h.ext_used, limit: Number(h.ext_lim) },
      messages: { used: h.msg_used, limit: Number(h.msg_lim) },
      storage: { usedBytes: Number(h.storage_used), limitBytes: Number(h.storage_lim) },
      resetsOn: nextMonthStart(),
    };
  });
}
