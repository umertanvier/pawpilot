'use client';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Link2,
  Pencil,
  Trash2,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  APPOINTMENT_KIND_LABEL,
  CALENDAR_ITEM_KINDS,
  CALENDAR_ITEM_LABEL,
  addDays,
  formatTimeOfDay,
  localParts,
  weekdayOf,
  zonedTimeToUtc,
  type AppointmentDto,
  type CalendarEventDto,
  type CalendarItemDto,
  type CalendarItemKind,
  type ContactDto,
  type EditScope,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { longDate, monthTitle, shortDate, weekdayShort } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button, ButtonLink } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { SelectField } from '../ui/field';
import { StatusPill } from '../health/bits';
import { AppointmentForm, EventForm, ScopeChooser, type PetOption } from './forms';
import { ItemActions } from './item-actions';

type View = 'month' | 'week' | 'day';

export const KIND_STYLE: Record<CalendarItemKind, { dot: string; chip: string }> = {
  appointment: { dot: 'bg-[#3d7fb8]', chip: 'bg-sky' },
  medication: { dot: 'bg-[#7a5bb0]', chip: 'bg-lavender' },
  preventive: { dot: 'bg-[#2f8a63]', chip: 'bg-mint' },
  vaccination: { dot: 'bg-[#c4693a]', chip: 'bg-peach' },
  refill: { dot: 'bg-[#a3782b]', chip: 'bg-peach' },
  event: { dot: 'bg-[#5d6b63]', chip: 'bg-surface-muted' },
  task: { dot: 'bg-[#b8563d]', chip: 'bg-peach' },
};

function rangeFor(view: View, date: string): { start: string; days: number } {
  if (view === 'day') return { start: date, days: 1 };
  if (view === 'week') return { start: addDays(date, -weekdayOf(date)), days: 7 };
  const first = `${date.slice(0, 7)}-01`;
  const start = addDays(first, -weekdayOf(first));
  const nextMonth = addDays(`${date.slice(0, 7)}-28`, 4).slice(0, 7) + '-01';
  const last = addDays(nextMonth, -1);
  const end = addDays(last, 6 - weekdayOf(last));
  return { start, days: Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1 };
}

function shift(view: View, date: string, dir: 1 | -1): string {
  if (view === 'day') return addDays(date, dir);
  if (view === 'week') return addDays(date, 7 * dir);
  const [y, m] = date.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return d.toISOString().slice(0, 10);
}

const itemTime = (i: CalendarItemDto) =>
  i.allDay || !i.localTime ? 'All day' : formatTimeOfDay(i.localTime);

export function CalendarView({
  pets,
  contacts,
  timezone,
  today,
  canHousehold,
}: {
  pets: PetOption[];
  contacts: ContactDto[];
  timezone: string;
  today: string;
  canHousehold: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const view = (
    ['month', 'week', 'day'].includes(sp.get('view') ?? '') ? sp.get('view') : 'month'
  ) as View;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('date') ?? '') ? sp.get('date')! : today;
  const petId = sp.get('pet') ?? '';
  const status = (sp.get('status') ?? 'all') as 'all' | 'open' | 'done';
  const kinds = (sp.get('kinds') ?? '')
    .split(',')
    .filter((k): k is CalendarItemKind => (CALENDAR_ITEM_KINDS as readonly string[]).includes(k));
  const [items, setItems] = useState<CalendarItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CalendarItemDto | null>(null);
  const [adding, setAdding] = useState<'menu' | 'event' | 'appointment' | null>(
    sp.get('new') ? 'menu' : null,
  );
  const [version, setVersion] = useState(0);
  const { start, days } = rangeFor(view, date);

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      next.delete('new');
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [sp, router, pathname],
  );

  const kindsKey = kinds.join(',');
  useEffect(() => {
    const from = zonedTimeToUtc(start, '00:00', timezone).toISOString();
    const to = zonedTimeToUtc(addDays(start, days), '00:00', timezone).toISOString();
    const qs = new URLSearchParams({ from, to, status });
    if (petId) qs.set('petId', petId);
    if (kindsKey) qs.set('kinds', kindsKey);
    let live = true;
    apiFetch<{ data: CalendarItemDto[] }>(`/calendar?${qs}`)
      .then((r) => {
        if (!live) return;
        setItems(r.data.sort((a, b) => a.start.localeCompare(b.start)));
        setError(null);
      })
      .catch((e: Error) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [start, days, timezone, status, petId, kindsKey, version]);

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarItemDto[]>();
    for (const i of items ?? []) {
      const d = localParts(new Date(i.start), timezone).date;
      const list = m.get(d) ?? [];
      list.push(i);
      m.set(d, list);
    }
    for (const list of m.values())
      list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
    return m;
  }, [items, timezone]);

  const reload = () => {
    setVersion((v) => v + 1);
    router.refresh();
  };
  const title =
    view === 'month'
      ? monthTitle(date)
      : view === 'week'
        ? `Week of ${shortDate(start)}`
        : longDate(date);
  const year = Number(today.slice(0, 4));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setParams({ date: shift(view, date, -1) })}
            className="grid size-11 place-items-center rounded-full border border-line bg-surface hover:bg-surface-muted"
          >
            <ChevronLeft className="size-5" aria-hidden />
            <span className="sr-only">Previous</span>
          </button>
          <button
            type="button"
            onClick={() => setParams({ date: shift(view, date, 1) })}
            className="grid size-11 place-items-center rounded-full border border-line bg-surface hover:bg-surface-muted"
          >
            <ChevronRight className="size-5" aria-hidden />
            <span className="sr-only">Next</span>
          </button>
          <h2 className="ml-1 text-xl font-bold tracking-tight text-ink" aria-live="polite">
            {title}
          </h2>
          {date !== today && (
            <Button size="sm" variant="ghost" onClick={() => setParams({ date: null })}>
              Today
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="View"
            className="flex rounded-full border border-line bg-surface p-1"
          >
            {(['month', 'week', 'day'] as View[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setParams({ view: v === 'month' ? null : v })}
                className={`min-h-9 rounded-full px-3.5 text-sm font-semibold capitalize ${view === v ? 'bg-primary text-on-primary' : 'text-ink hover:bg-surface-muted'}`}
              >
                {v}
              </button>
            ))}
          </div>
          {pets.some((p) => p.canEdit) && (
            <Button
              size="sm"
              icon={<CalendarPlus className="size-4" aria-hidden />}
              onClick={() => setAdding('menu')}
            >
              Add
            </Button>
          )}
        </div>
      </div>

      <details
        className="rounded-xl bg-surface p-3 shadow-card"
        open={Boolean(petId || kinds.length || status !== 'all')}
      >
        <summary className="cursor-pointer px-1 text-[15px] font-semibold text-ink">
          Filters{petId || kinds.length || status !== 'all' ? ' (on)' : ''}
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
          <SelectField
            label="Pet"
            value={petId}
            onChange={(e) => setParams({ pet: e.target.value || null })}
          >
            <option value="">All pets</option>
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Show"
            value={status}
            onChange={(e) =>
              setParams({ status: e.target.value === 'all' ? null : e.target.value })
            }
          >
            <option value="all">Everything</option>
            <option value="open">Still to do</option>
            <option value="done">Done or skipped</option>
          </SelectField>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold text-ink">Types</legend>
            <div className="flex flex-wrap gap-1.5">
              {CALENDAR_ITEM_KINDS.map((k) => {
                const on = kinds.length === 0 || kinds.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const base = kinds.length ? kinds : [...CALENDAR_ITEM_KINDS];
                      const next = on ? base.filter((x) => x !== k) : [...base, k];
                      setParams({
                        kinds:
                          next.length === CALENDAR_ITEM_KINDS.length || next.length === 0
                            ? null
                            : next.join(','),
                      });
                    }}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${on ? `${KIND_STYLE[k].chip} text-ink` : 'border border-line text-muted line-through'}`}
                  >
                    <span className={`size-2 rounded-full ${KIND_STYLE[k].dot}`} aria-hidden />
                    {CALENDAR_ITEM_LABEL[k]}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      </details>

      {error && <Alert tone="danger">{error}</Alert>}

      {view === 'month' ? (
        <div className="overflow-hidden rounded-xl bg-surface shadow-card">
          <div className="grid grid-cols-7 border-b border-line bg-surface-muted/60 text-center text-xs font-bold text-muted">
            {[0, 1, 2, 3, 4, 5, 6].map((d) => (
              <div key={d} className="py-2">
                {weekdayShort(d)}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {Array.from({ length: days }, (_, i) => addDays(start, i)).map((d) => {
              const list = byDay.get(d) ?? [];
              const inMonth = d.slice(0, 7) === date.slice(0, 7);
              return (
                <div
                  key={d}
                  className={`min-h-24 border-b border-r border-line p-1 sm:min-h-28 sm:p-1.5 ${inMonth ? '' : 'bg-surface-muted/40'}`}
                >
                  <button
                    type="button"
                    onClick={() => setParams({ view: 'day', date: d })}
                    aria-label={`${longDate(d)}: ${list.length} item${list.length === 1 ? '' : 's'}`}
                    className={`mb-1 grid size-7 place-items-center rounded-full text-sm font-semibold tabular ${d === today ? 'bg-primary text-on-primary' : inMonth ? 'text-ink hover:bg-surface-muted' : 'text-muted'}`}
                  >
                    {Number(d.slice(8))}
                  </button>
                  {list.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setParams({ view: 'day', date: d })}
                      className="flex flex-wrap items-center gap-1 px-1 sm:hidden"
                      aria-label={`Open ${longDate(d)}`}
                    >
                      {list.slice(0, 4).map((i) => (
                        <span
                          key={i.key}
                          className={`size-2 rounded-full ${KIND_STYLE[i.kind].dot} ${i.status === 'completed' || i.status === 'skipped' ? 'opacity-40' : ''}`}
                          aria-hidden
                        />
                      ))}
                      {list.length > 4 && (
                        <span className="text-[11px] font-semibold text-muted">
                          +{list.length - 4}
                        </span>
                      )}
                    </button>
                  )}
                  <ul className="hidden flex-col gap-0.5 sm:flex">
                    {list.slice(0, 3).map((i) => (
                      <li key={i.key}>
                        <button
                          type="button"
                          onClick={() => setSelected(i)}
                          className={`flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left text-xs ${KIND_STYLE[i.kind].chip} ${i.status === 'completed' || i.status === 'skipped' ? 'opacity-60 line-through' : ''}`}
                        >
                          <span
                            className={`size-1.5 shrink-0 rounded-full ${KIND_STYLE[i.kind].dot}`}
                            aria-hidden
                          />
                          <span className="hidden shrink-0 tabular sm:inline">
                            {i.allDay
                              ? ''
                              : formatTimeOfDay(i.localTime ?? '00:00').replace(':00', '')}
                          </span>
                          <span className="truncate font-medium">{i.title}</span>
                        </button>
                      </li>
                    ))}
                    {list.length > 3 && (
                      <li>
                        <button
                          type="button"
                          onClick={() => setParams({ view: 'day', date: d })}
                          className="px-1 text-xs font-semibold text-primary-strong hover:underline"
                        >
                          +{list.length - 3} more
                        </button>
                      </li>
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {Array.from({ length: days }, (_, i) => addDays(start, i)).map((d) => {
            const list = byDay.get(d) ?? [];
            return (
              <section
                key={d}
                aria-labelledby={`day-${d}`}
                className="rounded-xl bg-surface p-4 shadow-card"
              >
                <h3
                  id={`day-${d}`}
                  className={`mb-2 text-base font-bold ${d === today ? 'text-primary-strong' : 'text-ink'}`}
                >
                  {d === today ? `Today · ${shortDate(d, year)}` : longDate(d)}
                </h3>
                {items === null ? (
                  <p className="text-[15px] text-muted">Loading…</p>
                ) : list.length === 0 ? (
                  <p className="text-[15px] text-muted">Nothing scheduled.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-line">
                    {list.map((i) => (
                      <li key={i.key} className="flex flex-wrap items-center gap-3 py-2.5">
                        <span className="w-20 shrink-0 text-sm font-semibold text-muted tabular">
                          {itemTime(i)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelected(i)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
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
                        </button>
                        <StatusPill status={i.status} />
                        {view === 'day' && <ItemActions item={i} onDone={reload} compact />}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      <p className="flex items-center gap-1.5 text-sm text-muted">
        <Link2 className="size-4" aria-hidden /> Want this in Google, Apple or Outlook Calendar?{' '}
        <Link
          href="/settings/notifications#calendar-link"
          className="font-semibold text-primary-strong hover:underline"
        >
          Get a private calendar link
        </Link>
      </p>

      {selected && (
        <ItemDialog
          item={selected}
          pets={pets}
          contacts={contacts}
          today={today}
          canHousehold={canHousehold}
          onClose={() => setSelected(null)}
          onChanged={() => {
            setSelected(null);
            reload();
          }}
        />
      )}

      <Dialog open={adding === 'menu'} title="Add to the calendar" onClose={() => setAdding(null)}>
        <div className="grid gap-2">
          <button
            type="button"
            onClick={() => setAdding('appointment')}
            className="rounded-lg border border-line p-4 text-left hover:bg-surface-muted"
          >
            <span className="block font-semibold">Appointment</span>
            <span className="block text-sm text-muted">
              Vet visit, grooming or another booking — with reminders before it.
            </span>
          </button>
          <button
            type="button"
            onClick={() => setAdding('event')}
            className="rounded-lg border border-line p-4 text-left hover:bg-surface-muted"
          >
            <span className="block font-semibold">Reminder or event</span>
            <span className="block text-sm text-muted">
              Anything else, once or repeating: brush teeth, refill the water fountain, nail trim.
            </span>
          </button>
          {pets.filter((p) => p.canEdit).length > 0 && (
            <div className="rounded-lg border border-line p-4">
              <span className="block font-semibold">Medication or preventive care</span>
              <span className="block text-sm text-muted">
                These live with each pet’s health records:
              </span>
              <span className="mt-2 flex flex-wrap gap-2">
                {pets
                  .filter((p) => p.canEdit)
                  .map((p) => (
                    <span key={p.id} className="flex gap-2">
                      <ButtonLink
                        size="sm"
                        variant="secondary"
                        href={`/pets/${p.id}/health/medications/new`}
                      >
                        {p.name}: medication
                      </ButtonLink>
                      <ButtonLink
                        size="sm"
                        variant="secondary"
                        href={`/pets/${p.id}/health?tab=preventive`}
                      >
                        {p.name}: preventive
                      </ButtonLink>
                    </span>
                  ))}
              </span>
            </div>
          )}
        </div>
      </Dialog>
      <Dialog
        open={adding === 'event'}
        title="Add a reminder or event"
        onClose={() => setAdding(null)}
      >
        {adding === 'event' && (
          <EventForm
            pets={pets}
            canHousehold={canHousehold}
            today={today}
            defaultDate={date}
            onSaved={() => {
              setAdding(null);
              reload();
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={adding === 'appointment'}
        title="Add an appointment"
        onClose={() => setAdding(null)}
      >
        {adding === 'appointment' && (
          <AppointmentForm
            pets={pets}
            contacts={contacts}
            today={today}
            defaultDate={date}
            onSaved={() => {
              setAdding(null);
              reload();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function ItemDialog({
  item,
  pets,
  contacts,
  today,
  canHousehold,
  onClose,
  onChanged,
}: {
  item: CalendarItemDto;
  pets: PetOption[];
  contacts: ContactDto[];
  today: string;
  canHousehold: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'cancel' | 'delete'>('view');
  const [appt, setAppt] = useState<AppointmentDto | null>(null);
  const [event, setEvent] = useState<CalendarEventDto | null>(null);
  const [scope, setScope] = useState<EditScope>('this');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (item.kind === 'appointment')
      apiFetch<AppointmentDto>(`/appointments/${item.id}`)
        .then(setAppt)
        .catch((e: Error) => setError(e.message));
    if (item.kind === 'event')
      apiFetch<CalendarEventDto>(`/calendar/events/${item.id}`)
        .then(setEvent)
        .catch((e: Error) => setError(e.message));
  }, [item]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const when = `${longDate(item.localDate)}${item.allDay || !item.localTime ? '' : ` at ${formatTimeOfDay(item.localTime)}`}`;
  const link =
    item.link ??
    (item.kind === 'medication' || item.kind === 'refill'
      ? item.petId && `/pets/${item.petId}/health/medications/${item.id}`
      : item.kind === 'vaccination'
        ? item.petId && `/pets/${item.petId}/health?tab=vaccinations`
        : item.kind === 'preventive'
          ? item.petId && `/pets/${item.petId}/health?tab=preventive`
          : null);

  if (mode === 'edit' && appt)
    return (
      <Dialog open title="Edit appointment" onClose={onClose}>
        <AppointmentForm
          pets={pets}
          contacts={contacts}
          today={today}
          appt={appt}
          onSaved={onChanged}
        />
      </Dialog>
    );
  if (mode === 'edit' && event)
    return (
      <Dialog open title="Edit event" onClose={onClose}>
        <EventForm
          pets={pets}
          canHousehold={canHousehold}
          today={today}
          event={event}
          occurrence={{ start: item.start, date: item.localDate }}
          onSaved={onChanged}
        />
      </Dialog>
    );

  return (
    <Dialog open title={item.title} description={when} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold text-ink ${KIND_STYLE[item.kind].chip}`}
          >
            <span className={`size-2 rounded-full ${KIND_STYLE[item.kind].dot}`} aria-hidden />
            {item.kind === 'appointment' && appt
              ? APPOINTMENT_KIND_LABEL[appt.kind]
              : CALENDAR_ITEM_LABEL[item.kind]}
          </span>
          <StatusPill status={item.status} />
          {item.recurring && (
            <span className="text-sm text-muted">
              Repeats{event ? ` · ${event.recurrenceText}` : ''}
            </span>
          )}
        </div>
        {item.petName && <p className="text-[15px]">For {item.petName}</p>}
        {item.subtitle && (
          <p className="whitespace-pre-line text-[15px] text-muted">{item.subtitle}</p>
        )}
        {appt && (appt.reason || appt.notes) && (
          <p className="whitespace-pre-line text-[15px] text-muted">
            {[appt.reason, appt.notes].filter(Boolean).join('\n')}
          </p>
        )}
        {error && <Alert tone="danger">{error}</Alert>}

        <ItemActions item={item} onDone={onChanged} />

        {item.kind === 'appointment' && appt?.canEdit && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button
              size="sm"
              variant="secondary"
              icon={<Pencil className="size-4" aria-hidden />}
              onClick={() => setMode('edit')}
            >
              Edit
            </Button>
            {appt.status === 'scheduled' && new Date(appt.startsAt) <= new Date() && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() =>
                  run(() =>
                    apiFetch(`/appointments/${appt.id}`, {
                      method: 'PATCH',
                      body: { status: 'completed' },
                    }),
                  )
                }
              >
                Mark as attended
              </Button>
            )}
            {appt.status === 'scheduled' && (
              <Button
                size="sm"
                variant="ghost"
                icon={<XCircle className="size-4" aria-hidden />}
                loading={busy}
                onClick={() =>
                  run(() =>
                    apiFetch(`/appointments/${appt.id}`, {
                      method: 'PATCH',
                      body: { status: 'cancelled' },
                    }),
                  )
                }
              >
                Cancel appointment
              </Button>
            )}
            {appt.status !== 'scheduled' && (
              <Button
                size="sm"
                variant="ghost"
                loading={busy}
                onClick={() =>
                  run(() =>
                    apiFetch(`/appointments/${appt.id}`, {
                      method: 'PATCH',
                      body: { status: 'scheduled' },
                    }),
                  )
                }
              >
                Set back to scheduled
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 className="size-4" aria-hidden />}
              onClick={() => setMode('delete')}
            >
              Delete
            </Button>
          </div>
        )}

        {item.kind === 'event' && event?.canEdit && mode === 'view' && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button
              size="sm"
              variant="secondary"
              icon={<Pencil className="size-4" aria-hidden />}
              onClick={() => setMode('edit')}
            >
              Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<XCircle className="size-4" aria-hidden />}
              onClick={() =>
                event.rrule
                  ? setMode('cancel')
                  : run(() =>
                      apiFetch(`/calendar/events/${event.id}/cancel`, { body: { scope: 'all' } }),
                    )
              }
            >
              Cancel{event.rrule ? '…' : ''}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 className="size-4" aria-hidden />}
              onClick={() => setMode('delete')}
            >
              Delete{event.rrule ? ' series' : ''}
            </Button>
          </div>
        )}
        {mode === 'cancel' && event && (
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <ScopeChooser value={scope} onChange={setScope} verb="Cancel" />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMode('view')}>
                Back
              </Button>
              <Button
                loading={busy}
                onClick={() =>
                  run(() =>
                    apiFetch(`/calendar/events/${event.id}/cancel`, {
                      body: { scope, occurrence: item.start },
                    }),
                  )
                }
              >
                Cancel{' '}
                {scope === 'this' ? 'this one' : scope === 'following' ? 'this and after' : 'all'}
              </Button>
            </div>
          </div>
        )}

        {link && (
          <Link
            href={link}
            className="text-[15px] font-semibold text-primary-strong hover:underline"
          >
            {item.link?.startsWith('/wallet')
              ? 'Open the policy'
              : item.link?.startsWith('/vet-bills')
                ? 'Open the application'
                : `Open in ${item.petName ? `${item.petName}’s` : 'the'} health records`}
          </Link>
        )}
      </div>
      <ConfirmDialog
        open={mode === 'delete'}
        title={item.kind === 'appointment' ? 'Delete this appointment?' : 'Delete this event?'}
        confirmLabel="Delete"
        loading={busy}
        onClose={() => setMode('view')}
        onConfirm={() =>
          run(() =>
            apiFetch(
              item.kind === 'appointment'
                ? `/appointments/${item.id}`
                : `/calendar/events/${item.id}`,
              { method: 'DELETE' },
            ),
          )
        }
      >
        {item.recurring
          ? 'Every occurrence and its reminders are removed. To remove just one, use Cancel instead.'
          : 'Its reminders are removed too.'}
      </ConfirmDialog>
    </Dialog>
  );
}
