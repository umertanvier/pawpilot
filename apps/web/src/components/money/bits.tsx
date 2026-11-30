'use client';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { formatMoney, type DocumentListItemDto } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { shortDate } from '@/lib/format';
import { ButtonLink } from '../ui/button';
import { TextField } from '../ui/field';

/** Underlined section tabs (same look as Family & Caregivers). */
export function SectionTabs({
  label,
  tabs,
  exact,
}: {
  label: string;
  tabs: { href: string; label: string }[];
  /** Hrefs that only match exactly (the section's home). */
  exact: string[];
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {tabs.map((t) => {
          const active = exact.includes(t.href)
            ? pathname === t.href
            : pathname === t.href || pathname.startsWith(t.href + '/');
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

/** Shown in place of a feature the household's plan doesn't include. */
export function PlanGate({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-surface p-6">
      <div className="grid size-11 place-items-center rounded-lg bg-peach text-primary-strong">
        <Lock className="size-5" aria-hidden />
      </div>
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <div className="max-w-[62ch] text-[15px] text-muted">{children}</div>
      <ButtonLink href="/settings/subscription" size="sm">
        See plans
      </ButtonLink>
    </div>
  );
}

/** A dollar amount typed as text ("1,234.50"); the caller parses it with parseMoneyToCents. */
export function MoneyField({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  name,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  name?: string;
}) {
  return (
    <TextField
      label={label}
      name={name}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      value={value}
      required={required}
      onChange={(e) => onChange(e.target.value)}
      error={error}
      hint={hint}
    />
  );
}

export function Money({
  cents,
  className = '',
}: {
  cents: number | null | undefined;
  className?: string;
}) {
  return <span className={`tabular ${className}`}>{formatMoney(cents)}</span>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (key: string, withYear = false) => {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return withYear ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1]!;
};

function niceMax(v: number) {
  if (v <= 0) return 10000;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}
const tick = (cents: number) =>
  cents >= 1_000_000
    ? `$${(cents / 100_000).toFixed(0)}K`
    : formatMoney(cents, 'USD', { whole: true });

export interface MonthSeries {
  key: 'paid' | 'estimated';
  label: string;
  values: (number | null)[];
}

/**
 * Columns by month. One series (paid) or two side by side (paid and estimated), each with a
 * hover/focus tooltip, a legend when there are two, and a table view for screen readers.
 */
export function MonthColumns({
  months,
  series,
  title,
  height = 180,
}: {
  months: string[];
  series: MonthSeries[];
  title: string;
  height?: number;
}) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0))));
  const ticks = [0, max / 2, max];
  const fill = (k: MonthSeries['key']) =>
    k === 'paid' ? 'var(--pp-chart-paid)' : 'var(--pp-chart-estimated)';
  const yearOf = (m: string) => m.slice(0, 4);
  return (
    <figure className="flex flex-col gap-3" aria-labelledby={`${id}-cap`}>
      <figcaption id={`${id}-cap`} className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-semibold text-ink">{title}</span>
        <span className="flex flex-wrap items-center gap-4 text-sm text-muted">
          {series.length > 1 &&
            series.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="inline-block size-2.5 rounded-sm"
                  style={{ background: fill(s.key) }}
                />
                {s.label}
              </span>
            ))}
          <button
            type="button"
            onClick={() => setTable((t) => !t)}
            aria-pressed={table}
            className="font-semibold text-primary-strong underline-offset-2 hover:underline"
          >
            {table ? 'Show chart' : 'Show as table'}
          </button>
        </span>
      </figcaption>
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead>
              <tr className="border-b border-line text-left text-sm text-muted">
                <th className="py-2 pr-4 font-semibold">Month</th>
                {series.map((s) => (
                  <th key={s.key} className="py-2 pr-4 text-right font-semibold">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((m, i) => (
                <tr key={m} className="border-b border-line/60">
                  <td className="py-1.5 pr-4">{monthLabel(m, true)}</td>
                  {series.map((s) => (
                    <td key={s.key} className="tabular py-1.5 pr-4 text-right">
                      {s.values[i] == null ? '—' : formatMoney(s.values[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative flex gap-2" aria-hidden={false}>
          <div
            className="tabular flex shrink-0 flex-col justify-between pb-6 text-right text-xs text-muted"
            style={{ height }}
          >
            {[...ticks].reverse().map((t) => (
              <span key={t}>{tick(t)}</span>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <div
              className="absolute inset-x-0 top-0 flex flex-col justify-between"
              style={{ height: height - 24 }}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  className="h-px w-full"
                  style={{ background: 'var(--pp-chart-grid)' }}
                />
              ))}
            </div>
            <ul
              className="relative flex items-end"
              style={{ height: height - 24 }}
              aria-label={`${title}, by month`}
            >
              {months.map((m, i) => {
                const label = series
                  .map(
                    (s) =>
                      `${s.label} ${s.values[i] == null ? 'not yet' : formatMoney(s.values[i])}`,
                  )
                  .join(', ');
                return (
                  <li
                    key={m}
                    tabIndex={0}
                    aria-label={`${monthLabel(m, true)}: ${label}`}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover((h) => (h === i ? null : h))}
                    className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 rounded-sm focus-visible:outline-2"
                  >
                    {hover === i && (
                      <span className="pointer-events-none absolute inset-y-0 -inset-x-px rounded-sm bg-ink/5" />
                    )}
                    {series.map((s) => {
                      const v = s.values[i];
                      const h = v ? Math.max(2, (v / max) * (height - 24)) : 0;
                      return (
                        <span
                          key={s.key}
                          className="relative w-full max-w-6 rounded-t-[4px]"
                          style={{ height: h, background: fill(s.key) }}
                        />
                      );
                    })}
                    {hover === i && (
                      <span
                        role="tooltip"
                        className={`absolute bottom-full z-10 mb-2 w-max max-w-56 rounded-md bg-ink px-3 py-2 text-left text-xs text-bg shadow-raised ${i > months.length / 2 ? 'right-0' : 'left-0'}`}
                      >
                        <span className="block font-semibold">{monthLabel(m, true)}</span>
                        {series.map((s) => (
                          <span key={s.key} className="tabular block">
                            {s.label}: {s.values[i] == null ? '—' : formatMoney(s.values[i])}
                          </span>
                        ))}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-1 flex text-xs text-muted">
              {months.map((m, i) => (
                <span key={m} className="min-w-0 flex-1 truncate text-center">
                  {months.length > 14 && i % 3 !== 0
                    ? ''
                    : i === 0 || m.endsWith('-01')
                      ? `${monthLabel(m)} ${months.length > 6 || i === 0 ? `’${yearOf(m).slice(2)}` : ''}`
                      : monthLabel(m)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </figure>
  );
}

/** Horizontal bars for one measure (paid), largest first, value at the tip. */
export function ShareBars({
  rows,
  emptyText,
}: {
  rows: { key: string; label: string; cents: number; sub?: string }[];
  emptyText: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.cents));
  if (!rows.length) return <p className="text-[15px] text-muted">{emptyText}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className="min-w-0 truncate text-ink">{r.label}</span>
            <span className="tabular shrink-0 font-semibold text-ink">
              {formatMoney(r.cents)}
              {r.sub && <span className="ml-1.5 font-normal text-muted">{r.sub}</span>}
            </span>
          </div>
          <div className="h-2 w-full">
            <div
              className="h-2 rounded-r-[4px]"
              style={{
                width: `${Math.max(1, (r.cents / max) * 100)}%`,
                background: 'var(--pp-chart-paid)',
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A labelled little fact (used in summaries). */
export function Fact({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-0.5 ${className}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-[15px] font-semibold text-ink">{children}</dd>
    </div>
  );
}

export function SourceTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-muted">
      {children}
    </span>
  );
}

/**
 * Pick documents (with a role each) from the household's documents for a pet. Loads them from
 * the documents API; nothing leaves PawPilot.
 */
export function DocumentChooser<R extends string>({
  petId,
  roles,
  roleLabels,
  value,
  onChange,
  suggestRole,
}: {
  petId: string | null;
  roles: readonly R[];
  roleLabels: Record<R, string>;
  value: { documentId: string; role: R }[];
  onChange: (v: { documentId: string; role: R }[]) => void;
  suggestRole: (d: DocumentListItemDto) => R;
}) {
  const [docs, setDocs] = useState<DocumentListItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams({ pageSize: '50', sort: 'newest' });
    if (petId) qs.set('petId', petId);
    apiFetch<{ data: DocumentListItemDto[] }>(`/documents?${qs}`)
      .then((r) => live && setDocs(r.data))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [petId]);
  if (error) return <p className="text-[15px] text-danger">{error}</p>;
  if (!docs) return <p className="text-[15px] text-muted">Loading documents…</p>;
  if (!docs.length)
    return (
      <p className="text-[15px] text-muted">
        No documents yet.{' '}
        <Link href="/inbox?upload=1" className="font-semibold text-primary-strong underline">
          Upload one in the Care Inbox
        </Link>
        .
      </p>
    );
  const shown = docs.filter((d) => !q || d.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex flex-col gap-3">
      {docs.length > 8 && (
        <TextField label="Search documents" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <ul className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto rounded-md border border-line">
        {shown.map((d) => {
          const sel = value.find((v) => v.documentId === d.id);
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-[var(--pp-primary)]"
                  checked={Boolean(sel)}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? [...value, { documentId: d.id, role: suggestRole(d) }]
                        : value.filter((v) => v.documentId !== d.id),
                    )
                  }
                />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ink">
                    {d.title}
                  </span>
                  <span className="block text-sm text-muted">
                    {d.petName}
                    {d.documentDate
                      ? ` · ${shortDate(d.documentDate, new Date().getFullYear())}`
                      : ''}
                    {d.pageCount ? ` · ${d.pageCount} page${d.pageCount === 1 ? '' : 's'}` : ''}
                  </span>
                </span>
              </label>
              {sel && (
                <select
                  aria-label={`What “${d.title}” is`}
                  value={sel.role}
                  onChange={(e) =>
                    onChange(
                      value.map((v) =>
                        v.documentId === d.id ? { ...v, role: e.target.value as R } : v,
                      ),
                    )
                  }
                  className="min-h-10 rounded-md border border-line bg-surface px-2 text-sm"
                >
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabels[r]}
                    </option>
                  ))}
                </select>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Today's date (YYYY-MM-DD) in the browser's zone, for date inputs. */
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
