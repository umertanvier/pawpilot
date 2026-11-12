import type { Metadata } from 'next';
import { LegalDraftNotice } from '@/components/marketing/legal-draft';

export const metadata: Metadata = {
  title: 'Privacy policy',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 pt-8 sm:px-8">
      <h1 className="text-[36px] font-extrabold tracking-tight text-ink">Privacy policy</h1>
      <div className="mt-6">
        <LegalDraftNotice />
      </div>
      <div className="mt-8 space-y-6 text-[17px] leading-8 text-ink [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold">
        <p>
          This draft describes how PawPilot intends to handle information. The final policy will be
          published before launch.
        </p>
        <h2>What we collect</h2>
        <p>
          Your name, email address and the details you choose to add: optional phone number and ZIP
          code, your pets’ profiles, documents you upload, reminders, expenses and the people you
          invite to your household.
        </p>
        <h2>How we use it</h2>
        <p>
          To run PawPilot for you: storing your records, sending the reminders you set up, and
          showing information only to the people you allow. If you turn on AI document reading,
          document contents are sent to our AI provider to extract details for your review.
        </p>
        <h2>What we don’t do</h2>
        <p>
          We don’t sell your personal information and we don’t use advertising trackers. We never
          share records unless you create a share link or invite someone.
        </p>
        <h2>Your choices</h2>
        <p>
          You can edit your details, download a copy of your data, and delete your account from
          Settings. Deleted accounts are permanently removed after a 7-day grace period; backups
          expire on a rolling schedule.
        </p>
        <h2>Contact</h2>
        <p>Questions? Use the contact form on our support page.</p>
      </div>
    </article>
  );
}
