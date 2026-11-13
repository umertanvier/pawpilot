import type { Metadata } from 'next';
import {
  Bell,
  ChevronRight,
  CreditCard,
  HelpCircle,
  Home,
  Lock,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Settings' };

const sections = [
  {
    href: '/settings/profile',
    Icon: User,
    tile: 'bg-peach',
    title: 'Profile',
    body: 'Name, phone, time zone and units',
  },
  {
    href: '/settings/household',
    Icon: Home,
    tile: 'bg-mint',
    title: 'Household',
    body: 'Household name and time zone',
  },
  {
    href: '/settings/notifications',
    Icon: Bell,
    tile: 'bg-peach',
    title: 'Notifications',
    body: 'Phone and email reminders, quiet hours, calendar link',
  },
  {
    href: '/settings/security',
    Icon: Lock,
    tile: 'bg-sky',
    title: 'Sign-in and security',
    body: 'Email, password and signed-in devices',
  },
  {
    href: '/settings/privacy',
    Icon: ShieldCheck,
    tile: 'bg-lavender',
    title: 'Privacy',
    body: 'AI document reading and email preferences',
  },
  {
    href: '/settings/subscription',
    Icon: CreditCard,
    tile: 'bg-peach',
    title: 'Plan',
    body: 'Your plan and what it includes',
  },
  {
    href: '/settings/help',
    Icon: HelpCircle,
    tile: 'bg-mint',
    title: 'Help and support',
    body: 'Contact us, report a problem, policies',
  },
  {
    href: '/settings/account',
    Icon: Trash2,
    tile: 'bg-sky',
    title: 'Delete account',
    body: 'Permanently remove your account and data',
  },
];

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <ul className="overflow-hidden rounded-xl bg-surface shadow-card">
        {sections.map(({ href, Icon, tile, title, body }) => (
          <li key={href} className="border-b border-line last:border-0">
            <Link
              href={href}
              className="flex min-h-16 items-center gap-4 px-5 py-3 hover:bg-surface-muted/60"
            >
              <span
                className={`grid size-10 place-items-center rounded-md ${tile} text-primary-strong`}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="flex-1">
                <span className="block font-semibold text-ink">{title}</span>
                <span className="block text-sm text-muted">{body}</span>
              </span>
              <ChevronRight className="size-5 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
