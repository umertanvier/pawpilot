import 'server-only';
import {
  AppError,
  documentListQuerySchema,
  type AcceptedDocumentType,
  type ConfirmedItemDto,
  type DocumentDto,
  type DocumentListItemDto,
  type DocumentUpdateInput,
  type DuplicateDto,
  type ExtractionDto,
} from '@pawpilot/shared';
import type { z } from 'zod';
import { aiAvailable } from '../ai/provider';
import type { AuthContext } from '../auth';
import { renderDocumentPage } from '../documents/files';
import { withService, withUser, type Tx } from '../db';
import { enqueueJob } from '../jobs/queue';
import { fileStore } from '../storage';

export const DOC_BUCKET = 'pet-documents' as const;
export const PAGE_WIDTH = 1200;

export function docBase(storagePath: string): string {
  return storagePath.replace(/\/original\.[a-z]+$/, '');
}
export const docPaths = (householdId: string, docId: string, ext: string) => {
  const base = `household/${householdId}/doc/${docId}`;
  return { original: `${base}/original.${ext}`, thumb: `${base}/thumb.jpg` };
};
const pagePath = (storagePath: string, page: number) =>
  `${docBase(storagePath)}/pages/${page}-${PAGE_WIDTH}.jpg`;

export function allFilePaths(
  storagePath: string,
  thumbnailPath: string | null,
  pageCount: number | null,
) {
  const paths = [storagePath];
  if (thumbnailPath) paths.push(thumbnailPath);
  for (let p = 1; p <= Math.min(pageCount ?? 1, 400); p++) paths.push(pagePath(storagePath, p));
  return paths;
}

type DocRow = {
  id: string;
  household_id: string;
  pet_id: string;
  pet_name: string;
  title: string;
  original_filename: string;
  mime_type: AcceptedDocumentType;
  size_bytes: string | number;
  page_count: number | null;
  document_type: DocumentListItemDto['documentType'];
  type_confirmed: boolean;
  document_date: string | null;
  status: DocumentListItemDto['status'];
  status_reason: string | null;
  category_tags: string[];
  archived_at: Date | null;
  source: DocumentListItemDto['source'];
  thumbnail_path: string | null;
  storage_path: string;
  clinic_contact_id: string | null;
  open_duplicates: number;
  uploaded_by: string | null;
  created_at: Date;
  updated_at: Date;
};

const SELECT = (tx: Tx) => tx`
  select d.id, d.household_id, d.pet_id, p.name as pet_name, d.title, d.original_filename, d.mime_type,
         d.size_bytes, d.page_count, d.document_type, d.type_confirmed, d.document_date, d.status,
         d.status_reason, d.category_tags, d.archived_at, d.source, d.thumbnail_path, d.storage_path,
         d.clinic_contact_id,
         (select count(*)::int from public.document_duplicates x
           where x.document_id = d.id and x.resolution is null
             and public.pp_doc_perm(x.matches_document_id, 'view_documents')) as open_duplicates,
         coalesce(nullif(pr.display_name, ''), pr.full_name) as uploaded_by,
         d.created_at, d.updated_at
    from public.pet_documents d
    join public.pets p on p.id = d.pet_id
    left join public.profiles pr on pr.id = d.created_by`;

function toListItem(r: DocRow): DocumentListItemDto {
  return {
    id: r.id,
    petId: r.pet_id,
    petName: r.pet_name,
    title: r.title,
    originalFilename: r.original_filename,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    pageCount: r.page_count,
    documentType: r.document_type,
    typeConfirmed: r.type_confirmed,
    documentDate: r.document_date,
    status: r.archived_at ? 'archived' : r.status,
    statusReason: r.status_reason,
    categoryTags: r.category_tags ?? [],
    archivedAt: r.archived_at ? new Date(r.archived_at).toISOString() : null,
    source: r.source,
    hasThumbnail: Boolean(r.thumbnail_path),
    openDuplicates: r.open_duplicates,
    uploadedBy: r.uploaded_by,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

export async function listDocuments(
  ctx: AuthContext,
  query: z.output<typeof documentListQuerySchema>,
): Promise<{ data: DocumentListItemDto[]; page: number; pageSize: number; total: number }> {
  return withUser(ctx, async (tx) => {
    const q = query.q?.trim();
    const where = tx`
      where true
      ${query.archived === 'true' ? tx`and d.archived_at is not null` : tx`and d.archived_at is null`}
      ${query.petId ? tx`and d.pet_id = ${query.petId}` : tx``}
      ${query.type ? tx`and d.document_type = ${query.type}` : tx``}
      ${query.status ? tx`and d.status = ${query.status}` : tx``}
      ${query.from ? tx`and coalesce(d.document_date, d.created_at::date) >= ${query.from}` : tx``}
      ${query.to ? tx`and coalesce(d.document_date, d.created_at::date) <= ${query.to}` : tx``}
      ${
        q
          ? tx`and (d.search_tsv @@ websearch_to_tsquery('english', ${q})
                 or d.title ilike ${'%' + escapeLike(q) + '%'}
                 or d.original_filename ilike ${'%' + escapeLike(q) + '%'}
                 or exists (select 1 from public.document_chunks c
                             where c.document_id = d.id and c.search_tsv @@ websearch_to_tsquery('english', ${q})))`
          : tx``
      }`;
    const order =
      query.sort === 'oldest'
        ? tx`order by d.created_at asc, d.id`
        : query.sort === 'document_date'
          ? tx`order by coalesce(d.document_date, d.created_at::date) desc, d.created_at desc, d.id`
          : query.sort === 'title'
            ? tx`order by lower(d.title), d.id`
            : tx`order by d.created_at desc, d.id`;
    const offset = (query.page - 1) * query.pageSize;
    const rows = await tx<
      DocRow[]
    >`${SELECT(tx)} ${where} ${order} limit ${query.pageSize} offset ${offset}`;
    const counted = await tx<
      { n: number }[]
    >`select count(*)::int as n from public.pet_documents d ${where}`;
    const n = counted[0]!.n;
    return { data: rows.map(toListItem), page: query.page, pageSize: query.pageSize, total: n };
  });
}

type ExtractionRow = {
  id: string;
  version: number;
  status: ExtractionDto['status'];
  classified_type: ExtractionDto['classifiedType'];
  type_confidence: string | null;
  summary: string | null;
  pet_match: ExtractionDto['petMatch'];
  fields: ExtractionDto['fields'];
  line_items: unknown[];
  medications: unknown[];
  vaccinations: unknown[];
  treatments: unknown[];
  follow_ups: unknown[];
  extra_lists: Record<string, unknown[]> | null;
  validation_issues: ExtractionDto['validationIssues'];
  injection_suspected: boolean;
  created_at: Date;
};

export function extractionToDto(r: ExtractionRow): ExtractionDto {
  const lists: Record<string, unknown[]> = {};
  const put = (k: string, v: unknown[] | undefined) => {
    if (Array.isArray(v) && v.length) lists[k] = v;
  };
  put('medications', r.medications);
  put('vaccinations', r.vaccinations);
  put('treatments', r.treatments);
  put('line_items', r.line_items);
  put('follow_ups', r.follow_ups);
  for (const [k, v] of Object.entries(r.extra_lists ?? {})) put(k, v);
  const fields = r.fields;
  return {
    id: r.id,
    version: r.version,
    status: r.status,
    classifiedType: r.classified_type,
    typeConfidence: r.type_confidence == null ? null : Number(r.type_confidence),
    summary: r.summary,
    petMatch: r.pet_match,
    fields,
    lists: lists as ExtractionDto['lists'],
    validationIssues: r.validation_issues ?? [],
    injectionSuspected: r.injection_suspected,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function latestExtraction(tx: Tx, documentId: string): Promise<ExtractionDto | null> {
  const [r] = await tx<ExtractionRow[]>`
    select id, version, status, classified_type, type_confidence, summary, pet_match, fields, line_items,
           medications, vaccinations, treatments, follow_ups, extra_lists, validation_issues,
           injection_suspected, created_at
      from public.document_extractions where document_id = ${documentId}
     order by version desc limit 1`;
  return r ? extractionToDto(r) : null;
}

async function loadDocument(tx: Tx, ctx: AuthContext, id: string): Promise<DocumentDto> {
  const [row] = await tx<(DocRow & { can_manage: boolean })[]>`
    select * from (${SELECT(tx)} where d.id = ${id}) d2,
      lateral (select public.pp_has_pet_perm(d2.pet_id, 'manage_documents') as can_manage) perm`;
  if (!row) throw new AppError('NOT_FOUND', 'We couldn’t find that document.');
  const extraction = await latestExtraction(tx, id);
  const dups = await tx<
    {
      id: string;
      match_kind: DuplicateDto['matchKind'];
      similarity: string;
      resolution: string | null;
      other_id: string;
      other_title: string;
      other_created: Date;
      other_pages: number | null;
      other_mime: string;
    }[]
  >`
    select x.id, x.match_kind, x.similarity, x.resolution, o.id as other_id, o.title as other_title,
           o.created_at as other_created, o.page_count as other_pages, o.mime_type as other_mime
      from public.document_duplicates x
      join public.pet_documents o on o.id = x.matches_document_id
     where x.document_id = ${id}
     order by x.similarity desc`;
  const items = await tx<
    {
      id: string;
      kind: string;
      data: Record<string, unknown>;
      status: ConfirmedItemDto['status'];
      applied_table: string | null;
      created_at: Date;
    }[]
  >`select id, kind, data, status, applied_table, created_at from public.confirmed_items
     where document_id = ${id} order by created_at, kind`;
  const [me] = await tx<{ consent: boolean }[]>`
    select (privacy_prefs ? 'ai_processing_consent_at' and privacy_prefs->>'ai_processing_consent_at' is not null) as consent
      from public.profiles where id = ${ctx.userId}`;
  const configured = aiAvailable();
  const consent = Boolean(me?.consent);
  const base = toListItem(row);
  const readable = ['uploaded', 'failed', 'cancelled', 'review_required', 'confirmed'].includes(
    row.status,
  );
  const reasonUnavailable = !row.can_manage
    ? 'You can view this document but not change it.'
    : !configured
      ? 'AI reading isn’t set up yet. Your document is saved and searchable by its name.'
      : !consent
        ? 'Turn on “Let AI read documents” in Settings → Privacy to have PawPilot read it.'
        : row.archived_at
          ? 'Restore this document to read it.'
          : null;
  return {
    ...base,
    clinicContactId: row.clinic_contact_id,
    extraction,
    duplicates: dups.map((d) => ({
      id: d.id,
      matchKind: d.match_kind,
      similarity: Number(d.similarity),
      resolution: d.resolution,
      other: {
        id: d.other_id,
        title: d.other_title,
        createdAt: new Date(d.other_created).toISOString(),
        pageCount: d.other_pages,
        mimeType: d.other_mime,
      },
    })),
    confirmedItems: items.map((i) => ({
      id: i.id,
      kind: i.kind,
      data: i.data,
      status: i.status,
      appliedTable: i.applied_table,
      createdAt: new Date(i.created_at).toISOString(),
    })),
    permissions: { manage: row.can_manage },
    ai: { configured, consent, canRead: !reasonUnavailable && readable, reasonUnavailable },
  };
}

export async function getDocument(ctx: AuthContext, id: string): Promise<DocumentDto> {
  return withUser(ctx, (tx) => loadDocument(tx, ctx, id));
}

async function requireManage(tx: Tx, id: string) {
  const [d] = await tx<
    {
      ok: boolean;
      household_id: string;
      storage_path: string;
      thumbnail_path: string | null;
      page_count: number | null;
    }[]
  >`
    select public.pp_has_pet_perm(pet_id, 'manage_documents') as ok, household_id, storage_path, thumbnail_path, page_count
      from public.pet_documents where id = ${id}`;
  if (!d) throw new AppError('NOT_FOUND', 'We couldn’t find that document.');
  if (!d.ok) throw new AppError('FORBIDDEN', 'You don’t have permission to change this document.');
  return d;
}

export async function updateDocument(
  ctx: AuthContext,
  id: string,
  input: DocumentUpdateInput,
): Promise<DocumentDto> {
  return withUser(ctx, async (tx) => {
    await requireManage(tx, id);
    const cols: Record<string, unknown> = {};
    if (input.title !== undefined) cols.title = input.title;
    if (input.categoryTags !== undefined)
      cols.category_tags = [...new Set(input.categoryTags.map((t) => t.trim()).filter(Boolean))];
    if (input.petId !== undefined) {
      const [p] = await tx<
        { ok: boolean }[]
      >`select public.pp_has_pet_perm(${input.petId}, 'manage_documents') as ok`;
      if (!p?.ok)
        throw new AppError('VALIDATION_FAILED', undefined, {
          fields: { petId: 'Please choose one of your pets.' },
        });
      cols.pet_id = input.petId;
    }
    if (input.documentDate !== undefined) cols.document_date = input.documentDate;
    if (input.documentType !== undefined) {
      cols.document_type = input.documentType;
      cols.type_confirmed = true;
    }
    await tx`update public.pet_documents set ${tx(cols)} where id = ${id}`;
    return loadDocument(tx, ctx, id);
  }).then(async (dto) => {
    if (input.petId !== undefined) {
      // Search text follows the document to its new pet (server-side: chunks are read-only to people).
      await withService(
        (tx) =>
          tx`update public.document_chunks set pet_id = ${input.petId!} where document_id = ${id}`,
      );
    }
    return dto;
  });
}

export async function setDocumentArchived(
  ctx: AuthContext,
  id: string,
  archived: boolean,
): Promise<DocumentDto> {
  return withUser(ctx, async (tx) => {
    await requireManage(tx, id);
    await tx`update public.pet_documents set archived_at = ${archived ? new Date() : null} where id = ${id}`;
    return loadDocument(tx, ctx, id);
  });
}

/** Deleting is always the person's explicit choice (never automatic). Files are removed too. */
export async function deleteDocument(ctx: AuthContext, id: string): Promise<void> {
  const files = await withUser(ctx, async (tx) => {
    const d = await requireManage(tx, id);
    await tx`delete from public.pet_documents where id = ${id}`;
    return {
      householdId: d.household_id,
      paths: allFilePaths(d.storage_path, d.thumbnail_path, d.page_count),
    };
  });
  await removeDocumentFiles(files.householdId, files.paths);
}

export async function removeDocumentFiles(householdId: string, paths: string[]) {
  try {
    await fileStore().remove(DOC_BUCKET, paths);
  } catch {
    await enqueueJob(
      'delete_files',
      { bucket: DOC_BUCKET, paths },
      { householdId, maxAttempts: 5 },
    );
  }
}

async function readableDoc(ctx: AuthContext, id: string) {
  const [d] = await withUser(
    ctx,
    (tx) => tx<
      {
        storage_path: string;
        thumbnail_path: string | null;
        mime_type: AcceptedDocumentType;
        original_filename: string;
        title: string;
        page_count: number | null;
      }[]
    >`
      select storage_path, thumbnail_path, mime_type, original_filename, title, page_count
        from public.pet_documents where id = ${id}`,
  );
  if (!d) throw new AppError('NOT_FOUND', 'We couldn’t find that document.');
  return d;
}

export async function readDocumentFile(ctx: AuthContext, id: string) {
  const d = await readableDoc(ctx, id);
  const bytes = await fileStore().get(DOC_BUCKET, d.storage_path);
  if (!bytes) throw new AppError('NOT_FOUND', 'The file for this document is missing.');
  const ext = d.storage_path.split('.').pop();
  const safeTitle =
    d.title
      .replace(/[^\w .()-]+/g, '')
      .trim()
      .slice(0, 100) || 'document';
  return { bytes, mime: d.mime_type, filename: `${safeTitle}.${ext}` };
}

export async function readDocumentThumbnail(ctx: AuthContext, id: string) {
  const d = await readableDoc(ctx, id);
  if (!d.thumbnail_path) throw new AppError('NOT_FOUND');
  const bytes = await fileStore().get(DOC_BUCKET, d.thumbnail_path);
  if (!bytes) throw new AppError('NOT_FOUND');
  return bytes;
}

/** One page as a picture (cached after the first view). Works the same on web and phones. */
export async function readDocumentPage(ctx: AuthContext, id: string, page: number) {
  const d = await readableDoc(ctx, id);
  if (!Number.isInteger(page) || page < 1 || page > (d.page_count ?? 1))
    throw new AppError('NOT_FOUND');
  const cached = await fileStore().get(DOC_BUCKET, pagePath(d.storage_path, page));
  if (cached) return cached;
  const original = await fileStore().get(DOC_BUCKET, d.storage_path);
  if (!original) throw new AppError('NOT_FOUND', 'The file for this document is missing.');
  const jpeg = await renderDocumentPage(original, d.mime_type, page, PAGE_WIDTH);
  await fileStore()
    .put(DOC_BUCKET, pagePath(d.storage_path, page), jpeg, 'image/jpeg')
    .catch(() => {});
  return jpeg;
}

export async function resolveDuplicate(
  ctx: AuthContext,
  documentId: string,
  duplicateId: string,
  resolution: 'kept_both' | 'removed_new' | 'removed_existing' | 'dismissed',
): Promise<{ deletedDocumentId: string | null }> {
  const r = await withUser(ctx, async (tx) => {
    const [dup] = await tx<{ document_id: string; matches_document_id: string }[]>`
      select document_id, matches_document_id from public.document_duplicates
       where id = ${duplicateId} and document_id = ${documentId}`;
    if (!dup) throw new AppError('NOT_FOUND');
    await requireManage(tx, documentId);
    const target =
      resolution === 'removed_new'
        ? dup.document_id
        : resolution === 'removed_existing'
          ? dup.matches_document_id
          : null;
    let files: { householdId: string; paths: string[] } | null = null;
    if (target) {
      const t = await requireManage(tx, target);
      files = {
        householdId: t.household_id,
        paths: allFilePaths(t.storage_path, t.thumbnail_path, t.page_count),
      };
    }
    await tx`update public.document_duplicates
                set resolution = ${resolution}, resolved_by = ${ctx.userId}, resolved_at = now()
              where id = ${duplicateId}`;
    if (target) await tx`delete from public.pet_documents where id = ${target}`;
    return { target, files };
  });
  if (r.files) await removeDocumentFiles(r.files.householdId, r.files.paths);
  return { deletedDocumentId: r.target };
}

export interface HistoryEntryDto {
  id: string;
  action: string;
  actor: string;
  documentId: string | null;
  documentTitle: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

const ACTION_LABEL: Record<string, string> = {
  'document.created': 'Uploaded',
  'document.updated': 'Changed',
  'document.deleted': 'Deleted',
  'document.read_requested': 'Sent for AI reading',
  'document.reviewed': 'Reviewed and confirmed',
};

/** Upload history (Module 4): who uploaded, changed, read or deleted which document, when. */
export async function documentHistory(ctx: AuthContext, limit = 50): Promise<HistoryEntryDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<
      {
        id: string;
        action: string;
        actor_label: string;
        entity_id: string | null;
        details: Record<string, unknown>;
        created_at: Date;
        title: string | null;
      }[]
    >`
      select a.id::text, a.action, a.actor_label, a.entity_id, a.details, a.created_at, d.title
        from public.audit_logs a
        left join public.pet_documents d on d.id = a.entity_id
       where a.entity_type = 'document'
       order by a.created_at desc
       limit ${Math.min(Math.max(limit, 1), 200)}`;
    return rows.map((r) => ({
      id: r.id,
      action: ACTION_LABEL[r.action] ?? r.action,
      actor: r.actor_label,
      documentId: r.title ? r.entity_id : null,
      documentTitle: r.title ?? (r.details?.title as string | undefined) ?? null,
      details: r.details ?? {},
      createdAt: new Date(r.created_at).toISOString(),
    }));
  });
}
