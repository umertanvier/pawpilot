'use client';
import { ExternalLink, Plus } from 'lucide-react';
import { useState } from 'react';
import {
  PROGRAM_TYPES,
  PROGRAM_TYPE_LABEL,
  type AdminProgramDto,
  type IssueReportDto,
  type ProgramType,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { longDate } from '@/lib/format';
import { ReauthDialog } from '../app/reauth-dialog';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { SourceTag } from '../money/bits';

const STATUS_LABEL = {
  unverified: 'Needs checking',
  active: 'Verified (shown)',
  paused: 'Paused',
  retired: 'Retired',
} as const;
type Status = keyof typeof STATUS_LABEL;

/**
 * Directory editors check each listing against the organization's own website before it is
 * shown to anyone. Any edit sends a listing back to "Needs checking".
 */
export function AdminDirectory({
  programs: initial,
  reports: initialReports,
}: {
  programs: AdminProgramDto[];
  reports: IssueReportDto[];
}) {
  const [programs, setPrograms] = useState(initial);
  const [reports, setReports] = useState(initialReports);
  const [filter, setFilter] = useState<Status | 'all'>('unverified');
  const [selected, setSelected] = useState<AdminProgramDto | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reauth, setReauth] = useState<(() => Promise<void>) | null>(null);
  const shown = programs.filter((p) => filter === 'all' || p.status === filter);

  /** Runs a sensitive action; asks for the password again when the server needs a fresh check. */
  async function guarded(run: () => Promise<void>) {
    setError(null);
    try {
      await run();
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'REAUTH_REQUIRED') setReauth(() => run);
      else setError(e instanceof ApiClientError ? e.message : 'Something went wrong.');
    }
  }
  const upsert = (p: AdminProgramDto) => {
    setPrograms((all) =>
      all.some((x) => x.id === p.id) ? all.map((x) => (x.id === p.id ? p : x)) : [p, ...all],
    );
    setSelected(p);
  };

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        <Card>
          <CardHeader
            title="Listings"
            action={
              <Button
                size="sm"
                onClick={() => setSelected('new')}
                icon={<Plus className="size-4" aria-hidden />}
              >
                New
              </Button>
            }
          />
          <SelectField
            label="Show"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Status | 'all')}
          >
            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]} ({programs.filter((p) => p.status === s).length})
              </option>
            ))}
            <option value="all">All ({programs.length})</option>
          </SelectField>
          <ul className="mt-3 flex max-h-[70vh] flex-col divide-y divide-line overflow-y-auto">
            {shown.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setSelected(p)}
                  aria-current={selected !== 'new' && selected?.id === p.id ? 'true' : undefined}
                  className={`w-full px-2 py-2.5 text-left hover:bg-surface-muted ${selected !== 'new' && selected?.id === p.id ? 'bg-peach' : ''}`}
                >
                  <span className="block text-[15px] font-semibold">{p.name}</span>
                  <span className="block text-sm text-muted">
                    {PROGRAM_TYPE_LABEL[p.programType]}
                    {p.openReports
                      ? ` · ${p.openReports} open report${p.openReports === 1 ? '' : 's'}`
                      : ''}
                  </span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="py-3 text-[15px] text-muted">None.</li>}
          </ul>
        </Card>
        <div className="flex flex-col gap-6">
          {selected ? (
            <ProgramEditor
              key={selected === 'new' ? 'new' : `${selected.id}-${selected.updatedAt}`}
              program={selected === 'new' ? null : selected}
              onSave={(body) =>
                guarded(async () => {
                  const p =
                    selected === 'new'
                      ? await apiFetch<AdminProgramDto>('/admin/assistance/programs', { body })
                      : await apiFetch<AdminProgramDto>(
                          `/admin/assistance/programs/${selected.id}`,
                          { method: 'PUT', body },
                        );
                  upsert(p);
                  setNotice('Saved. The listing needs checking before it’s shown.');
                })
              }
              onStatus={(action, notes) =>
                guarded(async () => {
                  if (selected === 'new') return;
                  const p = await apiFetch<AdminProgramDto>(
                    `/admin/assistance/programs/${selected.id}/status`,
                    { body: { action, notes: notes || null } },
                  );
                  upsert(p);
                  setNotice(
                    action === 'verify'
                      ? 'Verified — it’s now shown in the Assistance Finder.'
                      : 'Status changed.',
                  );
                })
              }
            />
          ) : (
            <Card>
              <p className="text-[15px] text-muted">
                Choose a listing to check it, or add a new one.
              </p>
            </Card>
          )}
          <Card>
            <CardHeader title="Problem reports from users" />
            {reports.length === 0 ? (
              <p className="text-[15px] text-muted">No reports.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {reports.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold">{r.programName}</p>
                      <p className="text-sm text-muted">
                        {r.kind.replace(/_/g, ' ')}
                        {r.note ? ` — ${r.note}` : ''} · {longDate(r.createdAt.slice(0, 10))}
                      </p>
                    </div>
                    {r.status === 'open' ? (
                      <div className="flex gap-2">
                        {(['resolved', 'dismissed'] as const).map((s) => (
                          <Button
                            key={s}
                            size="sm"
                            variant={s === 'resolved' ? 'secondary' : 'ghost'}
                            onClick={() =>
                              guarded(async () => {
                                await apiFetch(`/admin/assistance/reports/${r.id}`, {
                                  body: { status: s },
                                });
                                setReports((all) =>
                                  all.map((x) => (x.id === r.id ? { ...x, status: s } : x)),
                                );
                              })
                            }
                          >
                            {s === 'resolved' ? 'Fixed' : 'Dismiss'}
                          </Button>
                        ))}
                      </div>
                    ) : (
                      <SourceTag>{r.status === 'resolved' ? 'Fixed' : 'Dismissed'}</SourceTag>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <ReauthDialog
        open={reauth !== null}
        onCancel={() => setReauth(null)}
        onDone={() => {
          const run = reauth;
          setReauth(null);
          if (run) void guarded(run);
        }}
      />
    </div>
  );
}

function ProgramEditor({
  program: p,
  onSave,
  onStatus,
}: {
  program: AdminProgramDto | null;
  onSave: (body: object) => Promise<void>;
  onStatus: (action: 'verify' | 'pause' | 'retire' | 'unverify', notes: string) => Promise<void>;
}) {
  const [f, setF] = useState({
    slug: p?.slug ?? '',
    name: p?.name ?? '',
    organization: p?.organization ?? '',
    programType: (p?.programType ?? 'nonprofit_assistance') as ProgramType,
    description: p?.description ?? '',
    websiteUrl: p?.websiteUrl ?? 'https://',
    applicationUrl: p?.applicationUrl ?? '',
    phone: p?.phone ?? '',
    email: p?.email ?? '',
    address: p?.address ?? '',
    city: p?.city ?? '',
    state: p?.state ?? '',
    latitude: p?.latitude?.toString() ?? '',
    longitude: p?.longitude?.toString() ?? '',
    coverageScope: p?.coverageScope ?? 'national',
    serviceStates: p?.serviceStates.join(', ') ?? '',
    serviceRadiusMiles: p?.serviceRadiusMiles?.toString() ?? '',
    eligibility: p?.eligibility ?? '',
    applicationRequirements: p?.applicationRequirements ?? '',
    dog: p ? p.species.includes('dog') : true,
    cat: p ? p.species.includes('cat') : true,
    sourceUrls: p?.sourceUrls.join('\n') ?? '',
    verificationNotes: p?.verificationNotes ?? '',
  });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (s: string) => (s.trim() ? Number(s) : null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy('save');
    await onSave({
      slug: f.slug.trim(),
      name: f.name.trim(),
      organization: f.organization.trim(),
      programType: f.programType,
      description: f.description.trim(),
      websiteUrl: f.websiteUrl.trim(),
      applicationUrl: f.applicationUrl.trim() || null,
      phone: f.phone.trim() || null,
      email: f.email.trim() || null,
      address: f.address.trim() || null,
      city: f.city.trim() || null,
      state: f.state.trim().toUpperCase() || null,
      latitude: num(f.latitude),
      longitude: num(f.longitude),
      coverageScope: f.coverageScope,
      serviceStates: f.serviceStates
        .split(/[\s,]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
      serviceRadiusMiles: num(f.serviceRadiusMiles),
      eligibility: f.eligibility.trim() || null,
      applicationRequirements: f.applicationRequirements.trim() || null,
      species: [...(f.dog ? ['dog'] : []), ...(f.cat ? ['cat'] : [])],
      sourceUrls: f.sourceUrls
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean),
      verificationNotes: f.verificationNotes.trim() || null,
    });
    setBusy(null);
  }
  async function status(a: 'verify' | 'pause' | 'retire' | 'unverify') {
    setBusy(a);
    await onStatus(a, notes);
    setBusy(null);
  }

  return (
    <Card>
      <CardHeader
        title={p ? p.name : 'New listing'}
        description={
          p
            ? `${STATUS_LABEL[p.status]}${p.lastVerifiedAt ? ` · last checked ${longDate(p.lastVerifiedAt.slice(0, 10))}${p.verifiedByName ? ` by ${p.verifiedByName}` : ''}` : ''}`
            : 'New listings start as “Needs checking”.'
        }
      />
      {p && (
        <div className="mb-5 rounded-lg border border-line p-4">
          <p className="text-[15px] font-semibold">Check it against the organization’s own pages</p>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {[p.websiteUrl, ...p.sourceUrls.filter((u) => u !== p.websiteUrl)].map((u) => (
              <li key={u}>
                <a
                  href={u}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary-strong underline"
                >
                  {u} <ExternalLink className="size-3" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-3">
            <TextField
              label="What you checked (saved with the status)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {p.status !== 'active' && (
              <Button size="sm" loading={busy === 'verify'} onClick={() => status('verify')}>
                Verified — show it
              </Button>
            )}
            {p.status === 'active' && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'pause'}
                onClick={() => status('pause')}
              >
                Pause
              </Button>
            )}
            {p.status !== 'unverified' && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'unverify'}
                onClick={() => status('unverify')}
              >
                Needs checking
              </Button>
            )}
            {p.status !== 'retired' && (
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'retire'}
                onClick={() => status('retire')}
              >
                Retire
              </Button>
            )}
          </div>
        </div>
      )}
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Name" value={f.name} onChange={(e) => set('name', e.target.value)} />
          <TextField
            label="Short id (slug)"
            value={f.slug}
            onChange={(e) => set('slug', e.target.value)}
            hint="Lowercase letters, numbers and dashes."
          />
          <TextField
            label="Organization"
            value={f.organization}
            onChange={(e) => set('organization', e.target.value)}
          />
          <SelectField
            label="Kind of help"
            value={f.programType}
            onChange={(e) => set('programType', e.target.value as ProgramType)}
          >
            {PROGRAM_TYPES.map((t) => (
              <option key={t} value={t}>
                {PROGRAM_TYPE_LABEL[t]}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Website (https)"
            value={f.websiteUrl}
            onChange={(e) => set('websiteUrl', e.target.value)}
          />
          <TextField
            label="How-to-apply page (optional)"
            value={f.applicationUrl}
            onChange={(e) => set('applicationUrl', e.target.value)}
          />
          <TextField
            label="Phone (optional)"
            value={f.phone}
            onChange={(e) => set('phone', e.target.value)}
          />
          <TextField
            label="Email (optional)"
            value={f.email}
            onChange={(e) => set('email', e.target.value)}
          />
        </div>
        <TextAreaField
          label="Description"
          rows={3}
          value={f.description}
          onChange={(e) => set('description', e.target.value)}
        />
        <TextAreaField
          label="Who it’s for (optional)"
          rows={2}
          value={f.eligibility}
          onChange={(e) => set('eligibility', e.target.value)}
        />
        <TextAreaField
          label="What they ask for (optional)"
          rows={2}
          value={f.applicationRequirements}
          onChange={(e) => set('applicationRequirements', e.target.value)}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField
            label="Serves"
            value={f.coverageScope}
            onChange={(e) => set('coverageScope', e.target.value as typeof f.coverageScope)}
          >
            <option value="national">The whole US</option>
            <option value="state">Certain states</option>
            <option value="regional">An area around a location</option>
            <option value="local">One city or town</option>
          </SelectField>
          <TextField
            label="States (e.g. MA, NH)"
            value={f.serviceStates}
            onChange={(e) => set('serviceStates', e.target.value)}
          />
          <TextField
            label="Radius in miles"
            inputMode="numeric"
            value={f.serviceRadiusMiles}
            onChange={(e) => set('serviceRadiusMiles', e.target.value)}
          />
          <TextField
            label="Address (optional)"
            value={f.address}
            onChange={(e) => set('address', e.target.value)}
          />
          <TextField label="City" value={f.city} onChange={(e) => set('city', e.target.value)} />
          <TextField
            label="State"
            value={f.state}
            maxLength={2}
            onChange={(e) => set('state', e.target.value)}
          />
          <TextField
            label="Latitude"
            inputMode="decimal"
            value={f.latitude}
            onChange={(e) => set('latitude', e.target.value)}
          />
          <TextField
            label="Longitude"
            inputMode="decimal"
            value={f.longitude}
            onChange={(e) => set('longitude', e.target.value)}
          />
          <div className="flex flex-col justify-end gap-2">
            <CheckboxField
              label="Dogs"
              checked={f.dog}
              onChange={(e) => set('dog', e.target.checked)}
            />
            <CheckboxField
              label="Cats"
              checked={f.cat}
              onChange={(e) => set('cat', e.target.checked)}
            />
          </div>
        </div>
        <TextAreaField
          label="Source links (one per line, https)"
          rows={3}
          value={f.sourceUrls}
          onChange={(e) => set('sourceUrls', e.target.value)}
        />
        <TextAreaField
          label="Editor notes (not shown to users)"
          rows={2}
          value={f.verificationNotes}
          onChange={(e) => set('verificationNotes', e.target.value)}
        />
        <div>
          <Button type="submit" loading={busy === 'save'}>
            {p ? 'Save changes' : 'Add listing'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
