import type { Metadata } from 'next';
import { ShareView } from '@/components/family/share-view';
import { Logo } from '@/components/logo';

export const metadata: Metadata = {
  title: 'Shared handover report',
  robots: { index: false, follow: false, noarchive: true },
};
export const dynamic = 'force-dynamic';

/** Public page for a share link. The content is fetched client-side so passcodes never sit in a URL. */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-5 sm:px-8">
        <Logo href="/" />
        <span className="text-sm text-muted">Shared privately with PawPilot</span>
      </header>
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 sm:px-8">
        <ShareView token={token} />
      </main>
    </div>
  );
}
