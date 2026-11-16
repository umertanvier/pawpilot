'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/family', label: 'People' },
  { href: '/family/tasks', label: 'Care tasks' },
  { href: '/family/sitter', label: 'Sitter Mode' },
  { href: '/family/handover', label: 'Handover reports' },
  { href: '/family/activity', label: 'Activity' },
];

export function FamilyTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Family sections" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {TABS.map((t) => {
          const active =
            t.href === '/family' ? pathname === '/family' : pathname.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3.5 text-[15px] font-semibold transition-colors ${
                  active
                    ? 'border-primary text-primary-strong'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
