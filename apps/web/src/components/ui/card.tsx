import type { ComponentProps, ReactNode } from 'react';

export function Card({ className = '', ...rest }: ComponentProps<'section'>) {
  return (
    <section className={`rounded-xl bg-surface p-5 shadow-card sm:p-6 ${className}`} {...rest} />
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-ink">{title}</h2>
        {description && <p className="mt-1 text-[15px] text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
      <div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[30px]">
          {title}
        </h1>
        {description && <p className="mt-1.5 max-w-[60ch] text-[15px] text-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
