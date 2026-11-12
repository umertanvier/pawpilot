import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line bg-surface/60 p-6">
      {icon && (
        <div className="grid size-11 place-items-center rounded-lg bg-peach text-primary-strong">
          {icon}
        </div>
      )}
      <h3 className="text-base font-bold text-ink">{title}</h3>
      {children && <div className="max-w-[60ch] text-[15px] text-muted">{children}</div>}
      {action}
    </div>
  );
}
