'use client';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AUTO_RENEW_TERMS, PLANS, type PlanCode } from '@pawpilot/shared';
import type { Offerings, Package } from '@revenuecat/purchases-js';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';

type Period = 'monthly' | 'annual';
const planOfPackage = (p: Package): PlanCode =>
  /family/i.test(p.product.identifier)
    ? 'family'
    : /plus/i.test(p.product.identifier)
      ? 'plus'
      : 'free';
const periodOfPackage = (p: Package): Period | null =>
  p.product.normalPeriodDuration === 'P1Y' || /annual|year/i.test(p.identifier)
    ? 'annual'
    : p.product.normalPeriodDuration === 'P1M' || /month/i.test(p.identifier)
      ? 'monthly'
      : null;
const trialText = (iso: string | null | undefined) => {
  const m = /^P(\d+)([DWM])$/.exec(iso ?? '');
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] === 'D' ? 'day' : m[2] === 'W' ? 'week' : 'month';
  return `${n}-${unit} free trial`;
};

/**
 * Website checkout through RevenueCat (Paddle takes the payment as merchant of record). Prices,
 * trials and taxes come from the checkout itself, never from this page's code.
 */
export function PlanPicker({
  apiKey,
  householdId,
  email,
  currentPlan,
  canSync,
}: {
  apiKey: string;
  householdId: string;
  email: string;
  currentPlan: PlanCode;
  canSync: boolean;
}) {
  const router = useRouter();
  const [offerings, setOfferings] = useState<Offerings | null>(null);
  const [period, setPeriod] = useState<Period>('annual');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { Purchases } = await import('@revenuecat/purchases-js');
        const p = Purchases.isConfigured()
          ? Purchases.getSharedInstance()
          : Purchases.configure({ apiKey, appUserId: householdId });
        const o = await p.getOfferings();
        if (!cancelled) setOfferings(o);
      } catch {
        if (!cancelled)
          setError('We couldn’t load the plans right now. Please try again in a moment.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiKey, householdId]);

  const packages = offerings?.current?.availablePackages ?? [];
  const shown = (['plus', 'family'] as const)
    .map((plan) => ({
      plan,
      pkg: packages.find((p) => planOfPackage(p) === plan && periodOfPackage(p) === period),
    }))
    .filter((x): x is { plan: 'plus' | 'family'; pkg: Package } => Boolean(x.pkg));

  async function buy(pkg: Package) {
    setBusy(pkg.identifier);
    setError(null);
    try {
      const { Purchases, ErrorCode, PurchasesError } = await import('@revenuecat/purchases-js');
      try {
        await Purchases.getSharedInstance().purchase({ rcPackage: pkg, customerEmail: email });
      } catch (e) {
        if (e instanceof PurchasesError && e.errorCode === ErrorCode.UserCancelledError) return;
        throw e;
      }
      setDone(true);
      // Ask RevenueCat right away when the server can; otherwise the webhook arrives in seconds.
      if (canSync) await apiFetch('/subscription/sync', { body: {} }).catch(() => undefined);
      else
        for (let i = 0; i < 10; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          const s = await apiFetch<{ plan: PlanCode }>('/subscription');
          if (s.plan !== currentPlan) break;
        }
      router.refresh();
    } catch (e) {
      setError(
        e instanceof ApiClientError
          ? e.message
          : 'The payment didn’t go through. You haven’t been charged — please try again.',
      );
    } finally {
      setBusy(null);
    }
  }

  if (done)
    return (
      <Alert tone="success" title="Thank you!">
        Your plan is being updated. It works on the website and in the phone app.
      </Alert>
    );
  return (
    <div className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <div
        role="radiogroup"
        aria-label="Billing period"
        className="inline-flex self-start rounded-full bg-surface-muted p-1"
      >
        {(['monthly', 'annual'] as const).map((p) => (
          <button
            key={p}
            role="radio"
            aria-checked={period === p}
            onClick={() => setPeriod(p)}
            className={`min-h-10 rounded-full px-4 text-[15px] font-semibold ${period === p ? 'bg-surface text-ink shadow-card' : 'text-muted'}`}
          >
            {p === 'monthly' ? 'Monthly' : 'Yearly'}
          </button>
        ))}
      </div>
      {!offerings && !error && <p className="text-[15px] text-muted">Loading plans…</p>}
      {offerings && shown.length === 0 && (
        <p className="text-[15px] text-muted">
          No {period === 'annual' ? 'yearly' : 'monthly'} plans are available right now.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {shown.map(({ plan, pkg }) => {
          const def = PLANS[plan];
          const trial = trialText(pkg.product.freeTrialPhase?.periodDuration);
          const current = plan === currentPlan;
          return (
            <section
              key={pkg.identifier}
              aria-labelledby={`pp-${plan}`}
              className="flex flex-col gap-3 rounded-xl border border-line p-5"
            >
              <h3 id={`pp-${plan}`} className="text-lg font-bold text-ink">
                {def.name}
              </h3>
              <p>
                <span className="text-3xl font-extrabold tabular text-ink">
                  {pkg.product.price.formattedPrice}
                </span>
                <span className="ml-1 text-muted">/ {period === 'annual' ? 'year' : 'month'}</span>
              </p>
              {trial && (
                <p className="text-[15px] font-semibold text-primary-strong">
                  {trial}, then {pkg.product.price.formattedPrice}
                </p>
              )}
              <ul className="space-y-1 text-[15px] text-ink">
                <li className="flex gap-2">
                  <Check className="mt-0.5 size-4 text-primary-strong" aria-hidden />
                  Up to {def.limits.maxPets} pets, {def.limits.maxMembers} other members
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 size-4 text-primary-strong" aria-hidden />
                  {def.limits.aiExtractionsPerMonth} AI document reads a month
                </li>
                {plan === 'family' && (
                  <li className="flex gap-2">
                    <Check className="mt-0.5 size-4 text-primary-strong" aria-hidden />
                    Sitter access, insurance and claims
                  </li>
                )}
              </ul>
              <Button
                className="mt-auto"
                disabled={current}
                loading={busy === pkg.identifier}
                onClick={() => void buy(pkg)}
              >
                {current ? 'Your plan' : trial ? 'Start free trial' : `Choose ${def.name}`}
              </Button>
            </section>
          );
        })}
      </div>
      <p className="text-sm text-muted">
        {AUTO_RENEW_TERMS} Payment is handled by Paddle, which adds any sales tax at checkout. See
        the{' '}
        <a href="/terms" className="underline">
          Terms
        </a>{' '}
        and{' '}
        <a href="/privacy" className="underline">
          Privacy policy
        </a>
        .
      </p>
    </div>
  );
}
