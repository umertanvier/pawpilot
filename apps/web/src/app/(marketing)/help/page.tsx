import type { Metadata } from 'next';
import Link from 'next/link';
import { HELP_ARTICLES } from '@pawpilot/shared';

export const metadata: Metadata = {
  title: 'Help center',
  description:
    'How PawPilot works: records, reminders, sharing care, money tools, reports and your privacy.',
  alternates: { canonical: '/help' },
};

export default function HelpIndex() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-8 sm:px-8">
      <h1 className="text-[36px] font-extrabold tracking-tight text-ink">Help center</h1>
      <p className="mt-3 max-w-[60ch] text-[17px] text-muted">
        Short guides to every part of PawPilot. For a pet emergency, contact your veterinarian or an
        emergency animal hospital right away.
      </p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {HELP_ARTICLES.map((a) => (
          <li key={a.slug}>
            <Link
              href={`/help/${a.slug}`}
              className="flex h-full flex-col gap-1 rounded-xl bg-surface p-5 shadow-card transition-colors hover:bg-surface-muted"
            >
              <span className="text-lg font-bold text-ink">{a.title}</span>
              <span className="text-[15px] text-muted">{a.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-[15px] text-muted">
        Didn’t find your answer?{' '}
        <Link href="/support" className="font-semibold text-primary-strong underline">
          Contact support
        </Link>
        .
      </p>
    </div>
  );
}
