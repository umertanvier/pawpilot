import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '../ui/card';

export function SettingsPage({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-2xl">
      <Link
        href="/settings"
        className="mb-3 inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-primary-strong"
      >
        <ChevronLeft className="size-4" aria-hidden /> Settings
      </Link>
      <PageHeader title={title} description={description} />
      <div className="rounded-xl bg-surface p-5 shadow-card sm:p-7">{children}</div>
    </div>
  );
}
