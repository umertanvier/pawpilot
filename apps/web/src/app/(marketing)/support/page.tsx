import type { Metadata } from 'next';
import { SupportForm } from '@/components/support-form';

export const metadata: Metadata = {
  title: 'Contact support',
  alternates: { canonical: '/support' },
};

export default function SupportPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 sm:px-8">
      <h1 className="text-[36px] font-extrabold tracking-tight text-ink">Contact support</h1>
      <p className="mt-3 text-[17px] text-muted">
        Report a problem, send feedback or ask a question. We reply by email. For a pet emergency,
        contact your veterinarian or an emergency animal hospital right away.
      </p>
      <div className="mt-8 rounded-xl bg-surface p-6 shadow-card">
        <SupportForm />
      </div>
    </div>
  );
}
