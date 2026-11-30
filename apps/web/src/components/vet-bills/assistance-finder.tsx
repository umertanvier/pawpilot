'use client';
import { ExternalLink, Flag, HandHeart, MapPin, Phone, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BILL_COPY,
  PROGRAM_TYPES,
  PROGRAM_TYPE_LABEL,
  type ApplicationDto,
  type AssistanceSearchResultDto,
  type ProgramDto,
  type ProgramType,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { longDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';

const ISSUE_KINDS = [
  ['outdated', 'Information is out of date'],
  ['wrong_contact', 'Website, phone or email is wrong'],
  ['closed', 'The program has closed or paused'],
  ['eligibility_changed', 'Who can apply has changed'],
  ['other', 'Something else'],
] as const;

export function AssistanceFinder({
  initialZip,
  pets,
  savedProgramIds,
}: {
  initialZip: string;
  pets: { id: string; name: string; species: string }[];
  savedProgramIds: Record<string, string>;
}) {
  const router = useRouter();
  const [zip, setZip] = useState(initialZip);
  const [species, setSpecies] = useState('');
  const [radius, setRadius] = useState('150');
  const [q, setQ] = useState('');
  const [types, setTypes] = useState<ProgramType[]>([]);
  const [result, setResult] = useState<AssistanceSearchResultDto | null>(null);
  const [zipError, setZipError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ProgramDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (!/^\d{5}$/.test(zip.trim())) {
      setZipError('Enter a 5-digit US ZIP code.');
      return;
    }
    setZipError(undefined);
    setLoading(true);
    setError(null);
    const p = new URLSearchParams({ zip: zip.trim(), radiusMiles: radius });
    if (species) p.set('species', species);
    if (q.trim()) p.set('q', q.trim());
    for (const t of types) p.append('types', t);
    try {
      setResult(await apiFetch<AssistanceSearchResultDto>(`/assistance/search?${p}`));
    } catch (err) {
      if (err instanceof ApiClientError && err.fields.zip) setZipError(err.fields.zip);
      else setError(err instanceof ApiClientError ? err.message : 'Couldn’t search right now.');
    } finally {
      setLoading(false);
    }
  }

  async function save(p: ProgramDto) {
    setSaving(p.id);
    setError(null);
    try {
      const pet = pets.length === 1 ? pets[0]!.id : null;
      const a = await apiFetch<ApplicationDto>('/assistance/applications', {
        body: { programId: p.id, petId: pet },
      });
      router.push(`/vet-bills/applications/${a.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Couldn’t save it.');
      setSaving(null);
    }
  }

  const groups = result
    ? PROGRAM_TYPES.map((t) => ({
        type: t,
        items: result.results.filter((r) => r.programType === t),
      })).filter((g) => g.items.length)
    : [];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <h2 className="text-lg font-bold tracking-tight">Find financial help near you</h2>
        <p className="mt-1 max-w-[70ch] text-[15px] text-muted">
          Programs in PawPilot’s directory are checked by a person before they’re shown. Each
          program decides who it helps — PawPilot can’t tell you whether you’ll qualify.
        </p>
        <form onSubmit={search} className="mt-4 flex flex-col gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              label="ZIP code"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={5}
              value={zip}
              onChange={(e) => setZip(e.target.value.replace(/\D/g, ''))}
              error={zipError}
            />
            <SelectField label="For a" value={species} onChange={(e) => setSpecies(e.target.value)}>
              <option value="">Dog or cat</option>
              <option value="dog">Dog</option>
              <option value="cat">Cat</option>
            </SelectField>
            <SelectField label="Within" value={radius} onChange={(e) => setRadius(e.target.value)}>
              {[25, 50, 100, 150, 250, 500].map((r) => (
                <option key={r} value={r}>
                  {r} miles
                </option>
              ))}
            </SelectField>
            <TextField
              label="Name contains (optional)"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              maxLength={80}
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">
              Kinds of help (leave empty for all)
            </legend>
            <div className="flex flex-wrap gap-2">
              {PROGRAM_TYPES.map((t) => {
                const on = types.includes(t);
                return (
                  <label
                    key={t}
                    className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-semibold ${on ? 'border-primary bg-peach' : 'border-line'}`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={(e) =>
                        setTypes(e.target.checked ? [...types, t] : types.filter((x) => x !== t))
                      }
                    />
                    {PROGRAM_TYPE_LABEL[t]}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div>
            <Button
              type="submit"
              loading={loading}
              icon={<Search className="size-4" aria-hidden />}
            >
              Search
            </Button>
          </div>
        </form>
      </Card>

      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {result && (
        <section
          aria-live="polite"
          aria-busy={loading || undefined}
          className="flex flex-col gap-5"
        >
          <Alert tone="warning">{result.notice}</Alert>
          <p className="text-[15px] text-muted">
            {result.results.length} {result.results.length === 1 ? 'program' : 'programs'} for{' '}
            {result.place ? `${result.place.city}, ${result.place.state}` : result.zip}.
          </p>
          {groups.length === 0 ? (
            <EmptyState
              icon={<HandHeart className="size-5" aria-hidden />}
              title="No verified programs match"
            >
              Try a wider distance or fewer filters. You can also track a program you found yourself
              on the Applications page. Your clinic may know local options, and some clinics offer
              payment plans directly.
            </EmptyState>
          ) : (
            groups.map((g) => (
              <section key={g.type} aria-labelledby={`g-${g.type}`} className="flex flex-col gap-3">
                <h3 id={`g-${g.type}`} className="text-base font-bold">
                  {PROGRAM_TYPE_LABEL[g.type]}
                </h3>
                <ul className="flex flex-col gap-3">
                  {g.items.map((p) => (
                    <li key={p.id} className="rounded-xl bg-surface p-5 shadow-card">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="text-base font-bold">{p.name}</h4>
                          <p className="text-sm text-muted">{p.organization}</p>
                        </div>
                        <p className="flex items-center gap-1.5 text-sm text-muted">
                          <MapPin className="size-4" aria-hidden />
                          {p.serviceArea}
                          {p.distanceMiles != null &&
                            ` · about ${Math.round(p.distanceMiles)} miles away`}
                        </p>
                      </div>
                      <p className="mt-2 text-[15px]">{p.description}</p>
                      {p.eligibility && (
                        <p className="mt-2 text-[15px]">
                          <span className="font-semibold">Who it’s for: </span>
                          {p.eligibility}
                        </p>
                      )}
                      {p.applicationRequirements && (
                        <p className="mt-1 text-[15px]">
                          <span className="font-semibold">What they ask for: </span>
                          {p.applicationRequirements}
                        </p>
                      )}
                      <p className="mt-2 text-sm text-muted">
                        Species:{' '}
                        {p.species.map((s) => (s === 'dog' ? 'dogs' : 'cats')).join(' and ')} · Last
                        checked by PawPilot {longDate(p.lastVerifiedAt.slice(0, 10))}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <a
                          href={p.applicationUrl ?? p.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-semibold hover:bg-surface-muted"
                        >
                          {p.applicationUrl ? 'How to apply' : 'Website'}{' '}
                          <ExternalLink className="size-3.5" aria-hidden />
                          <span className="sr-only">(opens in a new tab)</span>
                        </a>
                        {p.phone && (
                          <a
                            href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-semibold hover:bg-surface-muted"
                          >
                            <Phone className="size-3.5" aria-hidden /> {p.phone}
                          </a>
                        )}
                        {savedProgramIds[p.id] ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              router.push(`/vet-bills/applications/${savedProgramIds[p.id]}`)
                            }
                          >
                            Open your application
                          </Button>
                        ) : (
                          <Button size="sm" loading={saving === p.id} onClick={() => save(p)}>
                            Save and track
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setReporting(p)}
                          icon={<Flag className="size-3.5" aria-hidden />}
                        >
                          Report a problem
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
          <p className="text-xs text-muted">
            {BILL_COPY.neverSubmits} {result.attribution}
          </p>
        </section>
      )}
      <ReportDialog
        program={reporting}
        onClose={() => setReporting(null)}
        onDone={() => {
          setReporting(null);
          setNotice('Thanks — a person will check that listing.');
        }}
      />
    </div>
  );
}

function ReportDialog({
  program,
  onClose,
  onDone,
}: {
  program: ProgramDto | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<string>('outdated');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!program) return;
    setPending(true);
    setError(null);
    try {
      await apiFetch(`/assistance/programs/${program.id}/report`, {
        body: { kind, note: note.trim() || null },
      });
      setNote('');
      onDone();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Couldn’t send the report.');
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      open={program !== null}
      onClose={onClose}
      title="Report a problem with this listing"
      description={program?.name}
    >
      <form onSubmit={send} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <SelectField label="What’s wrong?" value={kind} onChange={(e) => setKind(e.target.value)}>
          {ISSUE_KINDS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label="Details (optional)"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
        />
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            Send report
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
