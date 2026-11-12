import 'server-only';
import {
  AppError,
  MAX_SCAN_PAGE_BYTES,
  UPLOAD_CHUNK_BYTES,
  formatBytes,
  type DocumentDto,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { uploadCompleteSchema, uploadStartSchema } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { chunkPages } from '../ai/extraction';
import {
  EXTENSION,
  hammingSimilarity,
  inspectDocument,
  sha256Hex,
  textFingerprint,
} from '../documents/files';
import { sniffImageType } from '../images';
import { withService, withUser } from '../db';
import { enqueueJob } from '../jobs/queue';
import { pdfFromImages } from '../pdf';
import { fileStore } from '../storage';
import { DOC_BUCKET, docPaths, getDocument } from './documents';
import { requestRead } from './document-ai';

/**
 * Resumable uploads (Module 4): the file is sent in pieces of up to 4 MB. If the connection
 * drops, the app asks which pieces arrived and sends only the missing ones.
 * Phone scans send one piece per photographed page; the server turns them into one PDF.
 */

export interface UploadSessionDto {
  id: string;
  mode: 'file' | 'scan';
  chunkSize: number;
  totalChunks: number;
  received: number[];
  status: 'open' | 'completed' | 'failed' | 'expired';
  documentId: string | null;
  expiresAt: string;
}

type SessionRow = {
  id: string;
  household_id: string;
  pet_id: string;
  user_id: string;
  mode: 'file' | 'scan';
  filename: string;
  declared_type: string;
  size_bytes: string | number;
  chunk_size: number;
  total_chunks: number;
  received: number[];
  status: UploadSessionDto['status'];
  document_id: string | null;
  expires_at: Date;
};

const toDto = (s: SessionRow): UploadSessionDto => ({
  id: s.id,
  mode: s.mode,
  chunkSize: s.chunk_size,
  totalChunks: s.total_chunks,
  received: [...(s.received ?? [])].sort((a, b) => a - b),
  status: s.status === 'open' && new Date(s.expires_at) < new Date() ? 'expired' : s.status,
  documentId: s.document_id,
  expiresAt: new Date(s.expires_at).toISOString(),
});

const partPath = (sessionId: string, index: number) => `${sessionId}/${index}`;

async function planLimits(householdId: string) {
  const [r] = await withService(
    (tx) => tx<{ max_mb: string; max_pages: string; storage: string; used: string }[]>`
      select public.pp_plan_limit(${householdId}, 'maxFileMb')::text as max_mb,
             public.pp_plan_limit(${householdId}, 'maxPagesPerDocument')::text as max_pages,
             public.pp_plan_limit(${householdId}, 'storageBytes')::text as storage,
             (select coalesce(sum(size_bytes), 0)::text from public.pet_documents where household_id = ${householdId}) as used`,
  );
  return {
    maxBytes: Number(r!.max_mb) * 1024 * 1024,
    maxPages: Number(r!.max_pages),
    storageBytes: Number(r!.storage),
    usedBytes: Number(r!.used),
  };
}

export async function startUpload(
  ctx: AuthContext,
  input: z.output<typeof uploadStartSchema>,
): Promise<UploadSessionDto> {
  const [pet] = await withUser(
    ctx,
    (tx) => tx<{ household_id: string; ok: boolean; archived: boolean }[]>`
      select household_id, public.pp_has_pet_perm(id, 'manage_documents') as ok, archived_at is not null as archived
        from public.pets where id = ${input.petId}`,
  );
  if (!pet)
    throw new AppError('VALIDATION_FAILED', undefined, {
      fields: { petId: 'Please choose one of your pets.' },
    });
  if (!pet.ok)
    throw new AppError('FORBIDDEN', 'You don’t have permission to add documents for this pet.');
  if (pet.archived)
    throw new AppError(
      'VALIDATION_FAILED',
      'This pet is archived. Restore the pet to add documents.',
    );

  const limits = await planLimits(pet.household_id);
  if (input.mode === 'file') {
    if (
      !['application/pdf', 'image/jpeg', 'image/png', 'image/jpg', ''].includes(
        input.contentType.toLowerCase(),
      )
    )
      throw new AppError(
        'UNSUPPORTED_MEDIA_TYPE',
        /hei[cf]/i.test(input.contentType)
          ? 'iPhone HEIC photos aren’t supported on the website yet. Use the PawPilot app, or export the photo as JPG.'
          : 'Please upload a PDF, JPG or PNG file.',
      );
    if (input.sizeBytes > limits.maxBytes)
      throw new AppError(
        'PAYLOAD_TOO_LARGE',
        `This file is ${formatBytes(input.sizeBytes)}. Files can be up to ${formatBytes(limits.maxBytes)} on your plan.`,
      );
  } else if (input.sizeBytes > input.pageCount! * MAX_SCAN_PAGE_BYTES) {
    throw new AppError('PAYLOAD_TOO_LARGE', 'These scanned pages are too large. Please try again.');
  }
  if (limits.usedBytes + Math.min(input.sizeBytes, limits.maxBytes) > limits.storageBytes)
    throw new AppError(
      'PLAN_REQUIRED',
      `Your plan’s ${formatBytes(limits.storageBytes)} of document storage is full. Delete documents you no longer need to make room.`,
    );

  const chunkSize = input.mode === 'scan' ? MAX_SCAN_PAGE_BYTES : UPLOAD_CHUNK_BYTES;
  const total =
    input.mode === 'scan' ? input.pageCount! : Math.max(1, Math.ceil(input.sizeBytes / chunkSize));
  const [s] = await withUser(
    ctx,
    (tx) => tx<SessionRow[]>`
      insert into public.document_upload_sessions
        (household_id, pet_id, user_id, mode, filename, declared_type, size_bytes, chunk_size, total_chunks)
      values (${pet.household_id}, ${input.petId}, ${ctx.userId}, ${input.mode}, ${input.filename},
              ${input.contentType.slice(0, 100)}, ${input.sizeBytes}, ${chunkSize}, ${total})
      returning *`,
  );
  return toDto(s!);
}

async function ownSession(ctx: AuthContext, id: string): Promise<SessionRow> {
  const [s] = await withUser(
    ctx,
    (tx) => tx<SessionRow[]>`select * from public.document_upload_sessions where id = ${id}`,
  );
  if (!s) throw new AppError('NOT_FOUND', 'That upload was not found. Please start again.');
  return s;
}

export async function getUpload(ctx: AuthContext, id: string): Promise<UploadSessionDto> {
  return toDto(await ownSession(ctx, id));
}

function assertOpen(s: SessionRow) {
  if (s.status === 'completed') throw new AppError('CONFLICT', 'This upload is already finished.');
  if (s.status !== 'open' || new Date(s.expires_at) < new Date())
    throw new AppError('VALIDATION_FAILED', 'This upload expired. Please start again.');
}

export async function putChunk(
  ctx: AuthContext,
  id: string,
  index: number,
  bytes: Uint8Array,
): Promise<UploadSessionDto> {
  const s = await ownSession(ctx, id);
  assertOpen(s);
  if (!Number.isInteger(index) || index < 0 || index >= s.total_chunks)
    throw new AppError('NOT_FOUND');
  if (s.mode === 'file') {
    const size = Number(s.size_bytes);
    const expected =
      index < s.total_chunks - 1 ? s.chunk_size : size - s.chunk_size * (s.total_chunks - 1);
    if (bytes.byteLength !== expected)
      throw new AppError(
        'VALIDATION_FAILED',
        'Part of the file arrived damaged. The app will send it again.',
      );
  } else {
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_SCAN_PAGE_BYTES)
      throw new AppError('PAYLOAD_TOO_LARGE', 'This scanned page is too large.');
    if (!sniffImageType(bytes))
      throw new AppError('UNSUPPORTED_MEDIA_TYPE', 'Scanned pages must be JPG or PNG photos.');
  }
  await fileStore().put('upload-parts', partPath(id, index), bytes, 'application/octet-stream');
  const [u] = await withUser(
    ctx,
    (tx) => tx<SessionRow[]>`
      update public.document_upload_sessions
         set received = (select array_agg(distinct x order by x) from unnest(received || ${index}::int) x)
       where id = ${id} returning *`,
  );
  return toDto(u!);
}

export async function completeUpload(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof uploadCompleteSchema>,
): Promise<{ document: DocumentDto; readStarted: boolean; readMessage: string | null }> {
  const s = await ownSession(ctx, id);
  assertOpen(s);
  const missing = Array.from({ length: s.total_chunks }, (_, i) => i).filter(
    (i) => !s.received.includes(i),
  );
  if (missing.length)
    throw new AppError('VALIDATION_FAILED', 'Some of the file hasn’t arrived yet.', {
      details: { missing },
    });

  const parts: Uint8Array[] = [];
  for (let i = 0; i < s.total_chunks; i++) {
    const p = await fileStore().get('upload-parts', partPath(id, i));
    if (!p)
      throw new AppError('VALIDATION_FAILED', 'Part of the upload was lost. Please start again.');
    parts.push(p);
  }
  const fail = async (e: unknown) => {
    await withUser(
      ctx,
      (tx) => tx`update public.document_upload_sessions set status = 'failed' where id = ${id}`,
    );
    await cleanupParts(id, s.total_chunks);
    throw e;
  };

  let raw: Uint8Array;
  try {
    if (s.mode === 'scan') raw = await pdfFromImages(parts);
    else {
      raw = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
      let o = 0;
      for (const p of parts) {
        raw.set(p, o);
        o += p.byteLength;
      }
    }
  } catch (e) {
    return fail(
      e instanceof AppError
        ? e
        : new AppError(
            'UNSUPPORTED_MEDIA_TYPE',
            'We couldn’t put the scanned pages together. Please try again.',
          ),
    );
  }

  const limits = await planLimits(s.household_id);
  let inspected: Awaited<ReturnType<typeof inspectDocument>>;
  try {
    inspected = await inspectDocument(raw, {
      maxBytes: limits.maxBytes,
      maxPages: limits.maxPages,
    });
  } catch (e) {
    return fail(e);
  }
  if (limits.usedBytes + inspected.bytes.byteLength > limits.storageBytes)
    return fail(
      new AppError(
        'PLAN_REQUIRED',
        `Your plan’s ${formatBytes(limits.storageBytes)} of document storage is full. Delete documents you no longer need to make room.`,
      ),
    );

  const docId = crypto.randomUUID();
  const ext = EXTENSION[inspected.mime];
  const paths = docPaths(s.household_id, docId, ext);
  await fileStore().put(DOC_BUCKET, paths.original, inspected.bytes, inspected.mime);
  await fileStore().put(DOC_BUCKET, paths.thumb, inspected.thumbnail, 'image/jpeg');

  const sha = sha256Hex(inspected.bytes);
  const fullText = inspected.text.join('\n');
  const fingerprint = textFingerprint(fullText);
  const hasText =
    inspected.mime === 'application/pdf' ? fullText.replace(/\s/g, '').length >= 40 : false;
  const baseName = s.filename.replace(/\.[A-Za-z0-9]{1,5}$/, '').trim();
  const title =
    input.title ??
    (s.mode === 'scan'
      ? `Scan ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
      : baseName || 'Document');
  const filename = s.mode === 'scan' ? `${title}.pdf` : s.filename;

  try {
    await withUser(ctx, async (tx) => {
      await tx`
        insert into public.pet_documents (id, household_id, pet_id, title, original_filename, mime_type, size_bytes,
          page_count, storage_path, thumbnail_path, sha256, perceptual_hash, text_fingerprint, has_text_layer, source)
        values (${docId}, ${s.household_id}, ${s.pet_id}, ${title.slice(0, 200)}, ${filename.slice(0, 255)},
          ${inspected.mime}, ${inspected.bytes.byteLength}, ${inspected.pageCount}, ${paths.original}, ${paths.thumb},
          ${sha}, ${inspected.perceptualHash}, ${fingerprint}, ${hasText}, ${s.mode === 'scan' ? 'camera_scan' : 'upload'})`;

      // Possible duplicates among documents this person can see. Never deleted automatically.
      const candidates = await tx<
        {
          id: string;
          sha256: string;
          perceptual_hash: string | null;
          text_fingerprint: string | null;
          original_filename: string;
          size_bytes: string;
        }[]
      >`
        select id, sha256, perceptual_hash, text_fingerprint, original_filename, size_bytes::text
          from public.pet_documents
         where household_id = ${s.household_id} and id <> ${docId}
         order by created_at desc limit 1000`;
      const found = new Map<string, { kind: string; similarity: number }>();
      for (const c of candidates) {
        let m: { kind: string; similarity: number } | null = null;
        if (c.sha256 === sha) m = { kind: 'exact_hash', similarity: 1 };
        else if (fingerprint && c.text_fingerprint === fingerprint)
          m = { kind: 'text_similar', similarity: 0.99 };
        else if (
          c.perceptual_hash &&
          hammingSimilarity(c.perceptual_hash, inspected.perceptualHash) >= 0.95
        )
          m = {
            kind: 'perceptual',
            similarity: hammingSimilarity(c.perceptual_hash, inspected.perceptualHash),
          };
        else if (
          c.original_filename === filename &&
          Number(c.size_bytes) === inspected.bytes.byteLength
        )
          m = { kind: 'metadata', similarity: 0.9 };
        if (m) found.set(c.id, m);
      }
      for (const [other, m] of [...found.entries()].slice(0, 5)) {
        await tx`insert into public.document_duplicates (household_id, document_id, matches_document_id, match_kind, similarity)
                 values (${s.household_id}, ${docId}, ${other}, ${m.kind}, ${Math.round(m.similarity * 1000) / 1000})
                 on conflict do nothing`;
      }
      await tx`update public.document_upload_sessions set status = 'completed', document_id = ${docId} where id = ${id}`;
    });
  } catch (e) {
    await fileStore()
      .remove(DOC_BUCKET, [paths.original, paths.thumb])
      .catch(() => {});
    return fail(e);
  }

  // A PDF's own text is searchable straight away — no AI needed.
  if (hasText) {
    const chunks = chunkPages(inspected.text);
    await withService(async (tx) => {
      for (const [i, c] of chunks.entries())
        await tx`insert into public.document_chunks (household_id, document_id, pet_id, chunk_index, page, content)
                 values (${s.household_id}, ${docId}, ${s.pet_id}, ${i}, ${c.page}, ${c.content})`;
    });
  }
  await cleanupParts(id, s.total_chunks);

  let readStarted = false;
  let readMessage: string | null = null;
  if (input.readNow) {
    try {
      await requestRead(ctx, docId);
      readStarted = true;
    } catch (e) {
      readMessage = e instanceof AppError ? e.message : null;
    }
  }
  return { document: await getDocument(ctx, docId), readStarted, readMessage };
}

async function cleanupParts(sessionId: string, total: number) {
  const paths = Array.from({ length: total }, (_, i) => partPath(sessionId, i));
  try {
    await fileStore().remove('upload-parts', paths);
  } catch {
    await enqueueJob('cleanup_upload', { paths }, { maxAttempts: 5 });
  }
}
