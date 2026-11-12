import type { Metadata } from 'next';
import { LegalDraftNotice } from '@/components/marketing/legal-draft';
import { SAFETY_COPY } from '@pawpilot/shared';

export const metadata: Metadata = {
  title: 'Terms of service',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 pt-8 sm:px-8">
      <h1 className="text-[36px] font-extrabold tracking-tight text-ink">Terms of service</h1>
      <div className="mt-6">
        <LegalDraftNotice />
      </div>
      <div className="mt-8 space-y-6 text-[17px] leading-8 text-ink [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold">
        <h2>Who can use PawPilot</h2>
        <p>
          You must be 18 or older to create an account. People you invite to your household must be
          at least 13.
        </p>
        <h2>Not veterinary advice</h2>
        <p>
          {SAFETY_COPY.notVetAdvice} {SAFETY_COPY.emergency}
        </p>
        <h2>AI features</h2>
        <p>
          AI can misread documents. You are responsible for reviewing extracted details before
          confirming them.
        </p>
        <h2>Money tools</h2>
        <p>
          {SAFETY_COPY.noCoverageGuarantee} {SAFETY_COPY.estimatesNotGuarantees}
        </p>
        <h2>Your content</h2>
        <p>
          You own what you upload. You give us permission to store and process it only to provide
          the service to you.
        </p>
      </div>
    </article>
  );
}
