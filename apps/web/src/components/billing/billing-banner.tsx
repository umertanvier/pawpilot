import { CreditCard } from 'lucide-react';
import Link from 'next/link';

/** Shown to the owner on every page while a payment problem is being retried. */
export function BillingBanner({
  graceEndsAt,
  timezone,
}: {
  graceEndsAt: string | null;
  timezone: string;
}) {
  const until = graceEndsAt
    ? new Date(graceEndsAt).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        timeZone: timezone,
      })
    : null;
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-bg px-4 py-3 text-ink"
    >
      <p className="flex items-center gap-2 text-[15px]">
        <CreditCard className="size-5 shrink-0" aria-hidden />
        There’s a problem with your subscription payment.
        {until
          ? ` You keep your plan until ${until} while it’s fixed.`
          : ' Update your payment method to keep your plan.'}
      </p>
      <Link
        href="/settings/subscription"
        className="text-[15px] font-semibold text-primary-strong underline"
      >
        Fix it
      </Link>
    </div>
  );
}
