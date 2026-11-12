import type { Metadata } from 'next';
import { MailCheck } from 'lucide-react';
import Link from 'next/link';
import { ResendVerification } from '@/components/auth/resend-verification';

export const metadata: Metadata = { title: 'Check your email', robots: { index: false } };

export default async function CheckEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;
  return (
    <div className="flex flex-col gap-4">
      <span className="grid size-12 place-items-center rounded-lg bg-mint text-success">
        <MailCheck className="size-6" aria-hidden />
      </span>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">Check your email</h1>
      <p className="text-[15px] leading-6 text-muted">
        We sent a link to {email ? <strong className="text-ink">{email}</strong> : 'your inbox'}.
        Open it on this device to verify your address and finish setting up. It can take a minute to
        arrive — check spam too.
      </p>
      {email && <ResendVerification email={email} />}
      <Link
        href="/sign-in"
        className="text-[15px] font-semibold text-primary-strong hover:underline"
      >
        Back to sign in
      </Link>
    </div>
  );
}
