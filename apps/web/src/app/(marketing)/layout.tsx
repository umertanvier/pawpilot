import Link from 'next/link';
import { Logo } from '@/components/logo';
import { ButtonLink } from '@/components/ui/button';

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-8">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-3">
          <Link
            href="/pricing"
            className="hidden rounded-md px-3 py-2 text-[15px] font-medium text-ink hover:text-primary-strong sm:inline-block"
          >
            Pricing
          </Link>
          <Link
            href="/sign-in"
            className="rounded-md px-3 py-2 text-[15px] font-medium text-ink hover:text-primary-strong"
          >
            Sign in
          </Link>
          <ButtonLink href="/sign-up" size="sm" className="px-4">
            Get started
          </ButtonLink>
        </nav>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="mt-20 border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-8">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-3 text-sm text-muted">
              Your pet’s entire care life, under control. PawPilot organizes information — it does
              not give veterinary advice.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-2 text-[15px]">
            <Link className="text-ink hover:text-primary-strong" href="/pricing">
              Pricing
            </Link>
            <Link className="text-ink hover:text-primary-strong" href="/help">
              Help center
            </Link>
            <Link className="text-ink hover:text-primary-strong" href="/support">
              Contact support
            </Link>
            <Link className="text-ink hover:text-primary-strong" href="/privacy">
              Privacy policy
            </Link>
            <Link className="text-ink hover:text-primary-strong" href="/terms">
              Terms of service
            </Link>
          </nav>
        </div>
        <p className="mx-auto max-w-6xl px-4 pb-8 text-sm text-muted sm:px-8">
          © {new Date().getFullYear()} PawPilot
        </p>
      </footer>
    </div>
  );
}
