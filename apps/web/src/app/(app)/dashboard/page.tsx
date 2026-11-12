import type { Metadata } from 'next';
import { Home, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { PLANS, SAFETY_COPY } from '@pawpilot/shared';
import { OnboardingCard } from '@/components/app/onboarding-card';
import { Alert } from '@/components/ui/alert';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Dashboard' };

function greeting(tz: string) {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(
      new Date(),
    ),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { me } = await requirePageUser();
  const { notice } = await searchParams;
  const household = me.households[0]!;
  const plan = PLANS[household.plan];
  const name = me.displayName || me.fullName.split(' ')[0] || 'there';

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-[15px] font-medium text-muted">{greeting(me.timezone)},</p>
        <h1 className="text-[30px] font-extrabold tracking-tight text-ink sm:text-[34px]">
          {name}
        </h1>
      </header>
      {notice === 'password_updated' && <Alert tone="success">Your password was updated.</Alert>}

      <OnboardingCard state={me.onboarding} />

      <div className="grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <EmptyState
          icon={<Sparkles className="size-5" aria-hidden />}
          title="Your pets will appear here"
        >
          Pet profiles, today’s care tasks and upcoming reminders arrive in the next update. Your
          account and household are ready for them.
        </EmptyState>
        <Card>
          <CardHeader
            title={household.name}
            description={`You’re the ${household.role === 'owner' ? 'owner' : 'member'} · ${plan.name} plan`}
          />
          <ul className="space-y-2 text-[15px] text-ink">
            <li className="flex items-center gap-2">
              <Home className="size-4 text-muted" aria-hidden /> Up to{' '}
              {plan.limits.maxPets === 1 ? '1 pet' : `${plan.limits.maxPets} pets`}
            </li>
          </ul>
          <Link
            href="/settings"
            className="mt-4 inline-block text-[15px] font-semibold text-primary-strong hover:underline"
          >
            Household settings
          </Link>
        </Card>
      </div>
      <p className="text-sm text-muted">{SAFETY_COPY.emergency}</p>
    </div>
  );
}
