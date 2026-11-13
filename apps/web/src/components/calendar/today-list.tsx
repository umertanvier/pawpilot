'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatTimeOfDay, type CalendarItemDto } from '@pawpilot/shared';
import { StatusPill } from '../health/bits';
import { KIND_STYLE } from './calendar-view';
import { ItemActions } from './item-actions';

/** Today's doses, appointments and care on the dashboard, with one-tap logging. */
export function TodayList({ items }: { items: CalendarItemDto[] }) {
  const router = useRouter();
  return (
    <ul className="flex flex-col divide-y divide-line">
      {items.map((i) => (
        <li key={i.key} className="flex flex-wrap items-center gap-3 py-3">
          <span className="w-20 shrink-0 text-sm font-semibold text-muted tabular">
            {i.allDay || !i.localTime ? 'Today' : formatTimeOfDay(i.localTime)}
          </span>
          <Link
            href={`/calendar?view=day&date=${i.localDate}`}
            className="flex min-w-0 flex-1 items-center gap-2"
          >
            <span
              className={`size-2.5 shrink-0 rounded-full ${KIND_STYLE[i.kind].dot}`}
              aria-hidden
            />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-ink">{i.title}</span>
              <span className="block truncate text-sm text-muted">
                {[i.petName, i.subtitle].filter(Boolean).join(' · ')}
              </span>
            </span>
          </Link>
          <StatusPill status={i.status} />
          <ItemActions item={i} onDone={() => router.refresh()} compact />
        </li>
      ))}
    </ul>
  );
}
