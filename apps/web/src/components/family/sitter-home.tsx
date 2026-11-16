'use client';
import { Check, Phone, PawPrint, Pill, SkipForward } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  SPECIES_LABEL,
  type CareTaskDto,
  type ContactDto,
  type SitterAccessDto,
} from '@pawpilot/shared';
import type { SitterOverviewDto } from '@/server/services/sitter';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { dateTimeIn, longDate, timeIn } from '@/lib/format';
import { StatusPill } from '../health/bits';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader, PageHeader } from '../ui/card';
import { TextField } from '../ui/field';

function PetPhoto({ pet }: { pet: SitterOverviewDto['pets'][number] }) {
  if (!pet.photoVersion)
    return (
      <span
        className="grid size-14 shrink-0 place-items-center rounded-full bg-peach text-primary-strong"
        aria-hidden
      >
        <PawPrint className="size-7" />
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image endpoint
    <img
      src={`/api/v1/pets/${pet.id}/photo?v=${pet.photoVersion}`}
      alt={`Photo of ${pet.name}`}
      className="size-14 shrink-0 rounded-full object-cover"
    />
  );
}

function Contact({ c }: { c: ContactDto }) {
  return (
    <li className="flex flex-col gap-0.5 py-2">
      <span className="font-semibold text-ink">
        {c.name}
        {c.organization && <span className="font-normal text-muted"> · {c.organization}</span>}
      </span>
      {c.phone && (
        <a
          href={`tel:${c.phone}`}
          className="inline-flex items-center gap-1.5 text-primary-strong hover:underline"
        >
          <Phone className="size-4" aria-hidden /> {c.phone}
        </a>
      )}
      {c.afterHoursPhone && (
        <a
          href={`tel:${c.afterHoursPhone}`}
          className="inline-flex items-center gap-1.5 text-primary-strong hover:underline"
        >
          <Phone className="size-4" aria-hidden /> After hours: {c.afterHoursPhone}
        </a>
      )}
      {c.address && <span className="text-sm text-muted">{c.address}</span>}
    </li>
  );
}

export function SitterHome({
  overview,
  windows,
  timezone,
  householdName,
}: {
  overview: SitterOverviewDto | null;
  windows: SitterAccessDto[];
  timezone: string;
  householdName: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  if (!overview) {
    const next = windows.find((w) => w.state === 'upcoming');
    const last = windows[0];
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={`Sitting for ${householdName}`} />
        <Card>
          {next ? (
            <Alert tone="info" title={`Your access opens ${dateTimeIn(next.startsAt, timezone)}`}>
              From then until {dateTimeIn(next.expiresAt, timezone)} you’ll see the pets, their
              instructions and your tasks here. Nothing to do until then.
            </Alert>
          ) : last ? (
            <Alert tone="info" title="Your sitting access has ended">
              Thanks for helping out. If you’re sitting again, the owner can open a new window and
              this page will fill in automatically.
            </Alert>
          ) : (
            <Alert tone="info" title="No sitting access yet">
              Once the owner sets your dates, everything you need will appear here.
            </Alert>
          )}
        </Card>
      </div>
    );
  }

  const done = async (t: CareTaskDto, status: 'completed' | 'skipped') => {
    setBusy(t.id + status);
    setError(null);
    try {
      await apiFetch(`/care-tasks/${t.id}/completions`, {
        body: { status, scheduledFor: t.nextDue, note: notes[t.id]?.trim() || null },
      });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };
  const ins = overview.instructions;
  const blocks: { label: string; text: string | null }[] = [
    { label: 'Feeding', text: ins.feeding },
    { label: 'Medication', text: ins.medication },
    { label: 'Daily routine and quirks', text: ins.careNotes },
    { label: 'If something goes wrong', text: ins.emergencyNotes },
    { label: 'House notes', text: ins.houseNotes },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Sitting for ${overview.householdName}`}
        description={`${longDate(overview.today)} · your access runs until ${dateTimeIn(overview.access.expiresAt, timezone)}.`}
      />
      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <CardHeader title="Reach the owner" />
        <p className="text-[15px] text-ink">
          <span className="font-semibold">{overview.owner.name}</span>
          {overview.owner.contact
            ? ` — ${overview.owner.contact}`
            : ' — no contact details written yet.'}
        </p>
      </Card>

      <Card>
        <CardHeader title={overview.pets.length === 1 ? 'The pet' : 'The pets'} />
        <ul className="flex flex-col gap-4">
          {overview.pets.map((p) => (
            <li key={p.id} className="flex gap-4">
              <PetPhoto pet={p} />
              <div className="min-w-0 text-[15px]">
                <p className="text-lg font-bold text-ink">
                  {p.name}{' '}
                  <span className="text-base font-normal text-muted">
                    · {SPECIES_LABEL[p.species as 'dog' | 'cat'] ?? p.species}
                  </span>
                </p>
                {p.allergies.length > 0 && (
                  <p className="font-semibold text-danger">Allergies: {p.allergies.join(', ')}</p>
                )}
                {p.medicalConditions.length > 0 && (
                  <p className="text-ink">Conditions: {p.medicalConditions.join(', ')}</p>
                )}
                {p.specialCareNotes && (
                  <p className="whitespace-pre-wrap text-ink">{p.specialCareNotes}</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="Today’s tasks"
          description={
            overview.todayTasks.length
              ? 'Tap done as you go — the owner sees it right away.'
              : 'Nothing scheduled for you today.'
          }
        />
        <ul className="divide-y divide-line">
          {overview.todayTasks.map((t) => (
            <li key={t.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{t.title}</span>
                {t.petName && <span className="text-muted">· {t.petName}</span>}
                {t.nextDue && (
                  <span className="text-muted">
                    · {t.time ? timeIn(t.nextDue, t.timezone) : 'any time'}
                  </span>
                )}
                {t.nextDueStatus && <StatusPill status={t.nextDueStatus} />}
              </div>
              {t.instructions && (
                <p className="whitespace-pre-wrap text-[15px] text-ink">{t.instructions}</p>
              )}
              {t.canComplete && t.nextDueStatus !== 'completed' && (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-48 flex-1">
                    <TextField
                      label="Note (optional)"
                      value={notes[t.id] ?? ''}
                      onChange={(e) => setNotes((n) => ({ ...n, [t.id]: e.target.value }))}
                    />
                  </div>
                  <Button
                    loading={busy === t.id + 'completed'}
                    onClick={() => done(t, 'completed')}
                    icon={<Check className="size-4" aria-hidden />}
                  >
                    Done
                  </Button>
                  <Button
                    variant="secondary"
                    loading={busy === t.id + 'skipped'}
                    onClick={() => done(t, 'skipped')}
                    icon={<SkipForward className="size-4" aria-hidden />}
                  >
                    Skip
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {overview.medications.length > 0 && (
        <Card>
          <CardHeader
            title="Medications"
            description="Give exactly as written. When in doubt, call the owner."
          />
          <ul className="divide-y divide-line text-[15px]">
            {overview.medications.map((m, i) => (
              <li key={i} className="flex gap-3 py-2">
                <Pill className="mt-1 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="font-semibold text-ink">
                    {m.name} <span className="font-normal text-muted">· {m.petName}</span>
                  </p>
                  <p className="text-ink">
                    {m.dosageText}, {m.frequencyText}
                    {m.schedule && ` (${m.schedule})`}
                  </p>
                  {m.instructions && <p className="text-muted">{m.instructions}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="Instructions from the owner" />
        {blocks.every((b) => !b.text) ? (
          <p className="text-[15px] text-muted">The owner hasn’t written instructions yet.</p>
        ) : (
          <dl className="flex flex-col gap-4 text-[15px]">
            {blocks
              .filter((b) => b.text)
              .map((b) => (
                <div key={b.label}>
                  <dt className="font-semibold text-ink">{b.label}</dt>
                  <dd className="whitespace-pre-wrap text-ink">{b.text}</dd>
                </div>
              ))}
          </dl>
        )}
      </Card>

      {(overview.emergencyContacts.length > 0 || overview.vetContacts.length > 0) && (
        <Card>
          <CardHeader title="Emergency and vet contacts" />
          <ul className="divide-y divide-line text-[15px]">
            {[...overview.emergencyContacts, ...overview.vetContacts].map((c) => (
              <Contact key={c.id} c={c} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
