'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ACTIVITY_FILTERS, type ActivityEntryDto } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { dateTimeIn } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { SelectField, TextField } from '../ui/field';

type Query = {
  petId?: string;
  actorId?: string;
  action?: string;
  from?: string;
  to?: string;
  limit: number;
};

export function ActivityFeed({
  householdId,
  timezone,
  initial,
  query,
  members,
  pets,
}: {
  householdId: string;
  timezone: string;
  initial: { items: ActivityEntryDto[]; nextBefore: string | null };
  query: Query;
  members: { id: string; name: string }[];
  pets: { id: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [extra, setExtra] = useState<ActivityEntryDto[]>([]);
  const [nextBefore, setNextBefore] = useState(initial.nextBefore);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = [...initial.items, ...extra];

  const apply = (patch: Partial<Query>) => {
    const q = new URLSearchParams();
    const merged = { ...query, ...patch };
    for (const k of ['petId', 'actorId', 'action', 'from', 'to'] as const)
      if (merged[k]) q.set(k, merged[k]!);
    router.replace(`${pathname}${q.size ? `?${q}` : ''}`);
    setExtra([]);
  };

  return (
    <Card>
      <CardHeader
        title="Activity"
        description="Who did what, and when. Everyone sees the pets they have access to; the owner sees everything."
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <SelectField
          label="What"
          value={query.action ?? ''}
          onChange={(e) => apply({ action: e.target.value || undefined })}
        >
          {ACTIVITY_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Who"
          value={query.actorId ?? ''}
          onChange={(e) => apply({ actorId: e.target.value || undefined })}
        >
          <option value="">Anyone</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Pet"
          value={query.petId ?? ''}
          onChange={(e) => apply({ petId: e.target.value || undefined })}
        >
          <option value="">Any pet</option>
          {pets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="From"
          type="date"
          value={query.from ?? ''}
          onChange={(e) => apply({ from: e.target.value || undefined })}
        />
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {items.length === 0 ? (
        <p className="text-[15px] text-muted">Nothing here yet.</p>
      ) : (
        <ol className="divide-y divide-line">
          {items.map((i) => (
            <li
              key={i.id}
              className="flex flex-col gap-0.5 py-3 text-[15px] sm:flex-row sm:items-baseline sm:gap-4"
            >
              <time dateTime={i.at} className="shrink-0 text-sm text-muted sm:w-40">
                {dateTimeIn(i.at, timezone)}
              </time>
              <p className="text-ink">
                <span className="font-semibold">{i.actor}</span> {i.text}
              </p>
            </li>
          ))}
        </ol>
      )}
      {nextBefore && (
        <div className="mt-4">
          <Button
            variant="secondary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const q = new URLSearchParams();
                for (const k of ['petId', 'actorId', 'action', 'from', 'to'] as const)
                  if (query[k]) q.set(k, query[k]!);
                q.set('before', nextBefore);
                const r = await apiFetch<{ items: ActivityEntryDto[]; nextBefore: string | null }>(
                  `/households/${householdId}/activity?${q}`,
                );
                setExtra((x) => [...x, ...r.items]);
                setNextBefore(r.nextBefore);
              } catch (e) {
                setError(e instanceof ApiClientError ? e.message : 'Please try again.');
              } finally {
                setBusy(false);
              }
            }}
          >
            Show older
          </Button>
        </div>
      )}
    </Card>
  );
}
