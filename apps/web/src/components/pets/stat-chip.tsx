import type { ReactNode } from 'react';

export function StatChip({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-surface-muted px-3 text-sm font-medium text-ink">
      {icon}
      {children}
    </span>
  );
}
