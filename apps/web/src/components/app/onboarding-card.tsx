'use client';
import { CheckCircle2, Circle, Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SAFETY_COPY } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import Link from 'next/link';
import { Button, buttonClass } from '../ui/button';
import { Card, CardHeader } from '../ui/card';

type State = Record<string, unknown>;

/**
 * Guided onboarding (Module 1). Steps whose features ship in later phases are shown as
 * "Coming soon" text — never as buttons that do nothing.
 */
const STEPS: { key: string; title: string; available: boolean }[] = [
  { key: 'account', title: 'Create your account and household', available: true },
  { key: 'how_it_works', title: 'Learn how PawPilot works', available: true },
  { key: 'add_pet', title: 'Add your first pet', available: true },
  { key: 'upload_records', title: 'Upload existing records', available: true },
  { key: 'set_reminders', title: 'Set up basic reminders', available: true },
  { key: 'invite_members', title: 'Invite household members', available: false },
];

export function OnboardingCard({ state }: { state: State }) {
  const router = useRouter();
  const [explainOpen, setExplainOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (state.dismissed) return null;

  async function update(body: Record<string, unknown>) {
    setBusy(true);
    await apiFetch('/me/onboarding', { method: 'PATCH', body }).catch(() => {});
    setBusy(false);
    router.refresh();
  }

  const done = (k: string) => state[k] === 'done' || state[k] === 'skipped';
  const completed = STEPS.filter((s) => done(s.key)).length;

  return (
    <Card aria-labelledby="onboarding-title">
      <CardHeader
        title="Getting started"
        description={`${completed} of ${STEPS.length} steps done. You can skip anything and come back later.`}
        action={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => update({ dismissed: true })}
            disabled={busy}
          >
            Hide
          </Button>
        }
      />
      <ol className="flex flex-col divide-y divide-line">
        {STEPS.map((s) => {
          const isDone = done(s.key);
          return (
            <li key={s.key} className="flex flex-wrap items-center gap-3 py-3">
              {isDone ? (
                <CheckCircle2 className="size-5 text-success" aria-label="Done" />
              ) : s.available ? (
                <Circle className="size-5 text-muted" aria-label="To do" />
              ) : (
                <Clock className="size-5 text-muted" aria-label="Coming soon" />
              )}
              <span
                className={`flex-1 text-[15px] ${isDone ? 'text-muted line-through' : 'font-medium text-ink'}`}
              >
                {s.title}
              </span>
              {!isDone && s.key === 'how_it_works' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setExplainOpen((o) => !o)}
                  aria-expanded={explainOpen}
                >
                  {explainOpen ? 'Close' : 'Show me'}
                </Button>
              )}
              {!isDone && s.key === 'upload_records' && (
                <Link href="/inbox?upload=1" className={buttonClass('secondary', 'sm')}>
                  Upload
                </Link>
              )}
              {!isDone && s.key === 'set_reminders' && (
                <Link href="/calendar?new=1" className={buttonClass('secondary', 'sm')}>
                  Add a reminder
                </Link>
              )}
              {!isDone && s.key === 'add_pet' && (
                <Link href="/pets/new" className={buttonClass('secondary', 'sm')}>
                  Add a pet
                </Link>
              )}
              {!isDone && !s.available && (
                <span className="text-sm text-muted">Coming in a later update</span>
              )}
              {s.key === 'how_it_works' && explainOpen && !isDone && (
                <div className="basis-full rounded-lg bg-surface-muted p-4 text-[15px] leading-6 text-ink">
                  <ol className="list-decimal space-y-1.5 pl-5">
                    <li>Add each of your pets.</li>
                    <li>Upload vet paperwork — PawPilot reads it and shows you what it found.</li>
                    <li>
                      Check each detail against the original and confirm. Nothing is saved as a
                      record until you do.
                    </li>
                    <li>
                      Confirmed details become reminders, a health timeline and spending totals.
                    </li>
                    <li>Invite family or a sitter and choose exactly what each person can see.</li>
                  </ol>
                  <p className="mt-3 text-sm text-muted">{SAFETY_COPY.notVetAdvice}</p>
                  <Button
                    className="mt-3"
                    size="sm"
                    loading={busy}
                    onClick={() => update({ step: 'how_it_works', status: 'done' })}
                  >
                    Got it
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
