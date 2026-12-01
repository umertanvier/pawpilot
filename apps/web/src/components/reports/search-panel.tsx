'use client';
import { Search as SearchIcon, SlidersHorizontal, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  SEARCH_TYPES,
  SEARCH_TYPE_LABEL,
  formatDateUS,
  type SearchResponseDto,
  type SearchType,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { CheckboxField, SelectField, TextField } from '../ui/field';

const EXAMPLES = [
  'the invoice from my last vet visit',
  'rabies certificate',
  'medications for my cat',
  'expenses in September',
];

export function SearchPanel({
  pets,
  naturalAllowed,
  isOwner,
  initialQuery,
}: {
  pets: { id: string; name: string }[];
  naturalAllowed: boolean;
  isOwner: boolean;
  initialQuery: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const [natural, setNatural] = useState(naturalAllowed);
  const [filters, setFilters] = useState(false);
  const [petId, setPetId] = useState('');
  const [types, setTypes] = useState<SearchType[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [docType, setDocType] = useState('');
  const [res, setRes] = useState<SearchResponseDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ran = useRef(false);

  async function run(query = q) {
    setBusy(true);
    setError(null);
    const p = new URLSearchParams();
    if (query.trim()) p.set('q', query.trim());
    if (petId) p.set('petId', petId);
    if (types.length) p.set('types', types.join(','));
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (docType) p.set('documentType', docType);
    if (natural && naturalAllowed) p.set('natural', 'true');
    try {
      setRes(await apiFetch<SearchResponseDto>(`/search?${p}`));
      window.history.replaceState(
        null,
        '',
        query.trim() ? `/search?q=${encodeURIComponent(query.trim())}` : '/search',
      );
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (ran.current || !initialQuery) return;
    ran.current = true;
    void run(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once for a query in the address
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <form
          role="search"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Search for"
                type="search"
                value={q}
                maxLength={200}
                onChange={(e) => setQ(e.target.value)}
                placeholder={
                  natural && naturalAllowed
                    ? 'Find the invoice from my last vet visit'
                    : 'Rabies, Maple Animal Hospital, invoice…'
                }
                autoFocus
              />
            </div>
            <Button
              type="submit"
              loading={busy}
              icon={<SearchIcon className="size-4" aria-hidden />}
            >
              Search
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {naturalAllowed ? (
              <CheckboxField
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="size-4 text-primary-strong" aria-hidden /> Understand
                    everyday words (pet names, “last”, months)
                  </span>
                }
                checked={natural}
                onChange={(e) => setNatural(e.target.checked)}
              />
            ) : (
              <p className="text-sm text-muted">
                Searching in everyday words is part of the Plus and Family plans.{' '}
                {isOwner && (
                  <Link
                    href="/settings/subscription"
                    className="font-semibold text-primary-strong underline"
                  >
                    See plans
                  </Link>
                )}
              </p>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-expanded={filters}
              onClick={() => setFilters(!filters)}
              icon={<SlidersHorizontal className="size-4" aria-hidden />}
            >
              Filters{types.length || petId || from || to || docType ? ' (on)' : ''}
            </Button>
          </div>
          {filters && (
            <div className="grid gap-3 rounded-lg bg-surface-muted p-3 sm:grid-cols-2">
              <SelectField label="Pet" value={petId} onChange={(e) => setPetId(e.target.value)}>
                <option value="">All pets</option>
                {pets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Kind of document"
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                hint="Searches documents only."
              >
                <option value="">Any</option>
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {DOCUMENT_TYPE_LABEL[t]}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="From"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <TextField
                label="To"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
              <fieldset className="sm:col-span-2">
                <legend className="mb-2 text-sm font-semibold text-ink">Look in</legend>
                <div className="flex flex-wrap gap-2">
                  {SEARCH_TYPES.map((t) => {
                    const on = types.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTypes(on ? types.filter((x) => x !== t) : [...types, t])}
                        className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface text-ink hover:bg-surface-muted'}`}
                      >
                        {SEARCH_TYPE_LABEL[t]}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          )}
        </form>
      </Card>
      {error && <Alert tone="danger">{error}</Alert>}
      {!res && !busy && (
        <div className="flex flex-wrap items-center gap-2 text-[15px] text-muted">
          Try:
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink hover:bg-surface-muted"
              onClick={() => {
                setQ(ex);
                void run(ex);
              }}
            >
              {ex}
            </button>
          ))}
        </div>
      )}
      {res?.interpreted && (
        <p className="text-[15px] text-muted" aria-live="polite">
          Understood as: {res.interpreted.explanation.join(' · ')}
          {res.interpreted.keywords && ` · words “${res.interpreted.keywords}”`}
        </p>
      )}
      {res && (
        <section aria-label="Results" aria-live="polite">
          {res.results.length === 0 ? (
            <Card>
              <p className="text-[15px] text-ink">Nothing found.</p>
              <p className="text-[15px] text-muted">
                Try fewer words, another spelling, or clear the filters. Results only include what
                you have permission to see.
              </p>
            </Card>
          ) : (
            <Card className="p-0 sm:p-0">
              <p className="border-b border-line px-5 py-3 text-sm text-muted">
                {res.results.length} result{res.results.length === 1 ? '' : 's'}
              </p>
              <ul className="divide-y divide-line">
                {res.results.map((r) => (
                  <li key={`${r.type}:${r.id}:${r.title}`}>
                    <Link
                      href={r.link}
                      className="flex flex-col gap-0.5 px-5 py-3 hover:bg-surface-muted/50"
                    >
                      <span className="text-sm font-semibold text-primary-strong">
                        {SEARCH_TYPE_LABEL[r.type]}
                        {r.petName && ` · ${r.petName}`}
                        {r.date && ` · ${formatDateUS(r.date)}`}
                      </span>
                      <span className="font-semibold text-ink">{r.title}</span>
                      {r.snippet && (
                        <span className="line-clamp-2 text-[15px] text-muted">{r.snippet}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      )}
    </div>
  );
}
