import type { Metadata } from 'next';
import { AppError, type InvitationPreviewDto } from '@pawpilot/shared';
import { InviteAccept } from '@/components/family/invite-accept';
import { Logo } from '@/components/logo';
import { getAuth } from '@/server/auth';
import { previewInvitation } from '@/server/services/members';
import { getMe } from '@/server/services/profile';

export const metadata: Metadata = {
  title: 'You’re invited',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let auth = null;
  try {
    auth = await getAuth(null);
  } catch {
    auth = null;
  }
  let preview: InvitationPreviewDto | null = null;
  let problem: string | null = null;
  try {
    preview = await previewInvitation(token, auth);
  } catch (e) {
    problem =
      e instanceof AppError ? e.message : 'This invitation link isn’t valid. Ask for a new one.';
  }
  let email: string | null = null;
  let hasHousehold = false;
  if (auth) {
    try {
      const me = await getMe(auth);
      email = me.email;
      hasHousehold = me.households.length > 0;
    } catch {
      email = auth.email;
    }
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-8">
        <Logo href="/" />
      </header>
      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-4">
        <InviteAccept
          token={token}
          preview={preview}
          problem={problem}
          signedInEmail={email}
          hasHousehold={hasHousehold}
        />
      </main>
    </div>
  );
}
