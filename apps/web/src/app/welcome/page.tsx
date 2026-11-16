import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/logo';
import { CreateHouseholdForm } from '@/components/app/create-household-form';
import { PendingInvitations } from '@/components/family/pending-invitations';
import { myPendingInvitations } from '@/server/services/members';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Welcome', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function WelcomePage() {
  const { auth, me } = await requirePageUser();
  if (me.households.length) redirect('/dashboard');
  const invitations = await myPendingInvitations(auth);
  const first = (me.fullName || '').split(' ')[0];
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-8">
        <Logo href="/welcome" />
      </header>
      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-6">
        <p className="text-[15px] font-semibold text-primary-strong">
          Step 1 of 6 · Your account is ready
        </p>
        <h1 className="mt-2 text-[32px] font-extrabold leading-tight tracking-tight text-ink">
          {first ? `Welcome, ${first}.` : 'Welcome.'}{' '}
          {invitations.length ? 'You’re invited.' : 'Let’s set up your household.'}
        </h1>
        {invitations.length > 0 && (
          <div className="mt-6">
            <PendingInvitations invitations={invitations} standalone />
            <p className="mt-6 text-[15px] text-muted">
              Or, if you’d rather run your own household:
            </p>
          </div>
        )}
        <p className="mt-3 text-[17px] leading-7 text-muted">
          A household is the private space where your pets, records and the people who help care for
          them live. Only people you invite can see inside.
        </p>
        <div className="mt-8 rounded-xl bg-surface p-6 shadow-card">
          <CreateHouseholdForm
            defaultName={me.fullName ? `${me.fullName.split(' ').slice(-1)[0]} household` : ''}
            defaultTimezone={me.timezone}
          />
        </div>
      </main>
    </div>
  );
}
