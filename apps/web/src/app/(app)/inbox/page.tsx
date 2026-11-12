import type { Metadata } from 'next';
import { AlertTriangle, FileText, History, Search } from 'lucide-react';
import Link from 'next/link';
import {
  DOCUMENT_SORTS,
  DOCUMENT_SORT_LABEL,
  DOCUMENT_STATUSES,
  DOCUMENT_STATUS_LABEL,
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  documentListQuerySchema,
  formatDateUS,
} from '@pawpilot/shared';
import { StatusChip } from '@/components/docs/status-chip';
import { UploadToggle } from '@/components/docs/upload-toggle';
import { Alert } from '@/components/ui/alert';
import { PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { aiAvailable } from '@/server/ai/provider';
import { getAiUsage } from '@/server/services/ai-usage';
import { listDocuments } from '@/server/services/documents';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Care Inbox' };

const selectCls = 'min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] text-ink';

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { auth, me } = await requirePageUser();
  const sp = await searchParams;
  const parsed = documentListQuerySchema.safeParse({
    q: sp.q || undefined,
    petId: sp.pet || undefined,
    type: sp.type || undefined,
    status: sp.status || undefined,
    from: sp.from || undefined,
    to: sp.to || undefined,
    archived: sp.archived === '1' ? 'true' : undefined,
    sort: sp.sort || undefined,
    page: sp.page || undefined,
  });
  const query = parsed.success ? parsed.data : documentListQuerySchema.parse({});
  const [list, pets, usage] = await Promise.all([
    listDocuments(auth, query),
    listPets(auth),
    getAiUsage(auth),
  ]);
  const managed = pets.filter((p) => p.permissions.manageDocuments);
  const readsLeft = Math.max(0, usage.extractions.limit - usage.extractions.used);
  const filtersOn = Boolean(
    query.q || query.petId || query.type || query.status || query.from || query.to,
  );
  const pages = Math.max(1, Math.ceil(list.total / query.pageSize));
  const link = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return `/inbox${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <PageHeader
        title="Care Inbox"
        description="All your pet paperwork in one place. PawPilot can read it for you — you check and confirm before anything is saved as a record."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/inbox/history"
              className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold text-primary-strong hover:bg-surface-muted"
            >
              <History className="size-4" aria-hidden /> Upload history
            </Link>
            <UploadToggle
              pets={managed.map((p) => ({ id: p.id, name: p.name }))}
              defaultPetId={query.petId}
              ai={{ configured: aiAvailable(), consent: me.privacy.aiProcessingConsent, readsLeft }}
              startOpen={sp.upload === '1'}
              canUpload={managed.length > 0}
            />
          </div>
        }
      />

      <p className="mb-5 text-sm text-muted">
        AI reads this month: {usage.extractions.used} of {usage.extractions.limit} · Storage:{' '}
        {Math.round(usage.storage.usedBytes / (1024 * 1024))} of{' '}
        {Math.round(usage.storage.limitBytes / (1024 * 1024))} MB · {usage.plan} plan
      </p>

      <form
        method="get"
        action="/inbox"
        role="search"
        className="mb-5 grid gap-3 rounded-xl bg-surface p-4 shadow-card sm:grid-cols-2 lg:grid-cols-4"
      >
        {sp.archived === '1' && <input type="hidden" name="archived" value="1" />}
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink sm:col-span-2">
          Search
          <span className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              type="search"
              name="q"
              defaultValue={query.q ?? ''}
              placeholder="Clinic, medication, “rabies”…"
              className={`${selectCls} w-full pl-9 font-normal`}
            />
          </span>
        </label>
        {pets.length > 1 && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            Pet
            <select
              name="pet"
              defaultValue={query.petId ?? ''}
              className={`${selectCls} font-normal`}
            >
              <option value="">All pets</option>
              {pets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          Type
          <select
            name="type"
            defaultValue={query.type ?? ''}
            className={`${selectCls} font-normal`}
          >
            <option value="">All types</option>
            {DOCUMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {DOCUMENT_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          Status
          <select
            name="status"
            defaultValue={query.status ?? ''}
            className={`${selectCls} font-normal`}
          >
            <option value="">Any status</option>
            {DOCUMENT_STATUSES.filter((s) => s !== 'archived').map((s) => (
              <option key={s} value={s}>
                {DOCUMENT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          From
          <input
            type="date"
            name="from"
            defaultValue={query.from ?? ''}
            className={`${selectCls} font-normal`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          To
          <input
            type="date"
            name="to"
            defaultValue={query.to ?? ''}
            className={`${selectCls} font-normal`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          Sort by
          <select name="sort" defaultValue={query.sort} className={`${selectCls} font-normal`}>
            {DOCUMENT_SORTS.map((s) => (
              <option key={s} value={s}>
                {DOCUMENT_SORT_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button
            type="submit"
            className="min-h-11 rounded-full bg-ink px-5 text-[15px] font-semibold text-bg"
          >
            Apply
          </button>
          {filtersOn && (
            <Link
              href={sp.archived === '1' ? '/inbox?archived=1' : '/inbox'}
              className="min-h-11 rounded-full px-4 py-2.5 text-[15px] font-semibold text-primary-strong hover:underline"
            >
              Clear
            </Link>
          )}
        </div>
      </form>
      {!parsed.success && (
        <div className="mb-4">
          <Alert tone="warning">Some filters weren’t valid and were ignored.</Alert>
        </div>
      )}

      <nav aria-label="Document list" className="mb-4 flex gap-2">
        <Link
          href={link({ archived: undefined, page: undefined })}
          aria-current={sp.archived !== '1' ? 'page' : undefined}
          className={`min-h-10 rounded-full px-4 py-2 text-[15px] font-semibold ${sp.archived !== '1' ? 'bg-ink text-bg' : 'bg-surface text-ink'}`}
        >
          Inbox
        </Link>
        <Link
          href={link({ archived: '1', page: undefined })}
          aria-current={sp.archived === '1' ? 'page' : undefined}
          className={`min-h-10 rounded-full px-4 py-2 text-[15px] font-semibold ${sp.archived === '1' ? 'bg-ink text-bg' : 'bg-surface text-ink'}`}
        >
          Archived
        </Link>
      </nav>

      {list.data.length === 0 ? (
        filtersOn ? (
          <EmptyState title="No documents match">Try fewer filters or different words.</EmptyState>
        ) : sp.archived === '1' ? (
          <EmptyState title="No archived documents">
            Archived documents appear here. They stay searchable and nothing is deleted.
          </EmptyState>
        ) : (
          <EmptyState
            icon={<FileText className="size-5" aria-hidden />}
            title="Your inbox is empty"
          >
            Upload vet invoices, vaccine certificates, prescriptions, lab results — anything about
            your pet. PDFs and photos both work.
          </EmptyState>
        )
      ) : (
        <>
          <p className="mb-2 text-sm text-muted" aria-live="polite">
            {list.total} document{list.total === 1 ? '' : 's'}
          </p>
          <ul className="flex flex-col gap-3">
            {list.data.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/inbox/${d.id}`}
                  className="flex items-center gap-4 rounded-xl bg-surface p-3 shadow-card transition-colors hover:bg-surface-muted/60"
                >
                  {d.hasThumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image route
                    <img
                      src={`/api/v1/documents/${d.id}/thumbnail`}
                      alt=""
                      width={56}
                      height={72}
                      className="h-[72px] w-14 shrink-0 rounded-md border border-line object-cover"
                    />
                  ) : (
                    <span className="grid h-[72px] w-14 shrink-0 place-items-center rounded-md bg-surface-muted">
                      <FileText className="size-6 text-muted" aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-bold text-ink">{d.title}</span>
                    <span className="block truncate text-sm text-muted">
                      {[
                        d.petName,
                        d.documentType
                          ? DOCUMENT_TYPE_LABEL[d.documentType] +
                            (d.typeConfirmed ? '' : ' (suggested)')
                          : null,
                        d.documentDate
                          ? formatDateUS(d.documentDate)
                          : `Uploaded ${formatDateUS(d.createdAt.slice(0, 10))}`,
                        d.pageCount && d.pageCount > 1 ? `${d.pageCount} pages` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {d.categoryTags.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {d.categoryTags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-ink"
                          >
                            {t}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <StatusChip status={d.status} />
                    {d.openDuplicates > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning">
                        <AlertTriangle className="size-3.5" aria-hidden /> Possible duplicate
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav
              aria-label="Pages"
              className="mt-6 flex items-center justify-center gap-3 text-[15px]"
            >
              {query.page > 1 ? (
                <Link
                  href={link({ page: String(query.page - 1) })}
                  className="rounded-full px-4 py-2 font-semibold text-primary-strong hover:bg-surface"
                >
                  Previous
                </Link>
              ) : null}
              <span className="text-muted">
                Page {query.page} of {pages}
              </span>
              {query.page < pages ? (
                <Link
                  href={link({ page: String(query.page + 1) })}
                  className="rounded-full px-4 py-2 font-semibold text-primary-strong hover:bg-surface"
                >
                  Next
                </Link>
              ) : null}
            </nav>
          )}
        </>
      )}
    </>
  );
}
