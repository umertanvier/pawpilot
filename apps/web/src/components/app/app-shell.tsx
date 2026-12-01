'use client';
import {
  CalendarDays,
  HandCoins,
  HeartPulse,
  Home,
  Inbox,
  LifeBuoy,
  LogOut,
  Menu,
  PawPrint,
  Search,
  Settings,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Logo } from '../logo';
import { NotificationBell } from '../notifications/notification-center';

/** Navigation shows only modules that are actually built. Pet reports live on each pet's page. */
const NAV = [
  { href: '/dashboard', label: 'Dashboard', Icon: Home },
  { href: '/search', label: 'Search', Icon: Search },
  { href: '/pets', label: 'My Pets', Icon: PawPrint },
  { href: '/health', label: 'Health', Icon: HeartPulse },
  { href: '/calendar', label: 'Calendar', Icon: CalendarDays },
  { href: '/family', label: 'Family & Caregivers', Icon: Users },
  { href: '/wallet', label: 'Pet Wallet', Icon: Wallet },
  { href: '/vet-bills', label: 'Vet Bill Rescue', Icon: HandCoins },
  { href: '/inbox', label: 'Care Inbox', Icon: Inbox },
  { href: '/assistant', label: 'Assistant', Icon: Sparkles },
  { href: '/settings', label: 'Settings', Icon: Settings },
];
/** A pet sitter sees one focused screen plus their own account settings. */
const SITTER_NAV = [
  { href: '/sitter', label: 'Sitter Mode', Icon: PawPrint },
  { href: '/calendar', label: 'Calendar', Icon: CalendarDays },
  { href: '/settings', label: 'Settings', Icon: Settings },
];

export function AppShell({
  children,
  userName,
  householdName,
  sitter = false,
}: {
  children: React.ReactNode;
  userName: string;
  householdName: string;
  sitter?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await apiFetch('/auth/signout', { body: {} }).catch(() => {});
    router.replace('/sign-in?error=signed_out');
    router.refresh();
  }

  const nav = (
    <nav aria-label="App" className="flex flex-1 flex-col gap-1">
      {(sitter ? SITTER_NAV : NAV).map(({ href, label, Icon }) => {
        const active =
          href === '/health'
            ? pathname === '/health' || /^\/pets\/[^/]+\/health/.test(pathname)
            : href === '/pets'
              ? (pathname === href || pathname.startsWith(href + '/')) &&
                !/^\/pets\/[^/]+\/health/.test(pathname)
              : pathname === href || pathname.startsWith(href + '/');
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-semibold transition-colors ${
              active ? 'bg-surface text-primary-strong shadow-card' : 'text-ink hover:bg-surface/70'
            }`}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        );
      })}
      <div className="mt-auto flex flex-col gap-1 border-t border-line pt-4">
        <Link
          href="/settings/help"
          onClick={() => setOpen(false)}
          className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-ink hover:bg-surface/70"
        >
          <LifeBuoy className="size-5" aria-hidden /> Help and support
        </Link>
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium text-ink hover:bg-surface/70"
        >
          <LogOut className="size-5" aria-hidden /> {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
        <p className="px-3 pt-2 text-sm text-muted">
          <span className="block font-semibold text-ink">{userName}</span>
          {householdName}
        </p>
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="hidden flex-col print:!hidden gap-8 bg-surface-muted/70 px-4 py-6 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:self-start">
        <div className="flex items-center justify-between px-2">
          <Logo href={sitter ? '/sitter' : '/dashboard'} />
          <NotificationBell />
        </div>
        {nav}
      </aside>

      <div className="sticky top-0 z-30 flex items-center justify-between print:hidden border-b border-line bg-bg/95 px-4 py-3 backdrop-blur lg:hidden">
        <Logo href={sitter ? '/sitter' : '/dashboard'} />
        <div className="flex items-center gap-1">
          {!sitter && (
            <Link
              href="/search"
              className="grid size-11 place-items-center rounded-lg text-ink hover:bg-surface"
            >
              <Search className="size-5" aria-hidden />
              <span className="sr-only">Search</span>
            </Link>
          )}
          <NotificationBell onNavigate={() => setOpen(false)} />
          <button
            type="button"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((o) => !o)}
            className="grid size-11 place-items-center rounded-lg text-ink hover:bg-surface"
          >
            {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
            <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          </button>
        </div>
      </div>
      {open && (
        <div
          id="mobile-nav"
          className="fixed inset-x-0 bottom-0 top-[69px] z-20 flex flex-col bg-bg px-4 py-4 lg:hidden"
        >
          {nav}
        </div>
      )}

      <main id="main" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
        {children}
      </main>
    </div>
  );
}
