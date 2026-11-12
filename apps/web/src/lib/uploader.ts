'use client';
import type { DocumentDto } from '@pawpilot/shared';
import { ApiClientError, apiFetch } from './api-client';

interface Session {
  id: string;
  chunkSize: number;
  totalChunks: number;
  received: number[];
  status: string;
}

export interface UploadResult {
  document: DocumentDto;
  readStarted: boolean;
  readMessage: string | null;
}

const key = (f: File, petId: string) => `pp-upload:${petId}:${f.name}:${f.size}:${f.lastModified}`;

function remember(k: string, id: string | null) {
  try {
    if (id) sessionStorage.setItem(k, id);
    else sessionStorage.removeItem(k);
  } catch {
    // Private mode etc.: resuming after a page reload just won't be available.
  }
}
function recall(k: string): string | null {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
}

function putChunk(
  sessionId: string,
  index: number,
  blob: Blob,
  onProgress: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `/api/v1/documents/uploads/${sessionId}/chunks/${index}`);
    xhr.setRequestHeader('content-type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = 'Part of the upload failed.';
      try {
        msg = JSON.parse(xhr.responseText).error.message ?? msg;
      } catch {
        /* keep default */
      }
      reject(
        new ApiClientError(
          xhr.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL',
          msg,
          {},
          xhr.status,
        ),
      );
    };
    xhr.onerror = () =>
      reject(new ApiClientError('UPSTREAM_UNAVAILABLE', 'The connection dropped.', {}, 0));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    xhr.send(blob);
  });
}

/**
 * Upload a file in 4 MB pieces. If the connection drops, calling this again with the same file
 * resumes: only the missing pieces are sent.
 */
export async function uploadDocument(
  file: File,
  petId: string,
  opts: { readNow: boolean; onProgress?: (fraction: number) => void; signal?: AbortSignal },
): Promise<UploadResult> {
  const k = key(file, petId);
  let session: Session | null = null;
  const existing = recall(k);
  if (existing) {
    session = await apiFetch<Session>(`/documents/uploads/${existing}`).catch(() => null);
    if (session && session.status !== 'open') session = null;
  }
  if (!session) {
    session = await apiFetch<Session>('/documents/uploads', {
      body: { petId, filename: file.name, contentType: file.type, sizeBytes: file.size },
    });
    remember(k, session.id);
  }
  const done = new Set(session.received);
  let sent = [...done].reduce(
    (n, i) => n + Math.min(session!.chunkSize, file.size - i * session!.chunkSize),
    0,
  );
  opts.onProgress?.(sent / file.size);

  for (let i = 0; i < session.totalChunks; i++) {
    if (done.has(i)) continue;
    const blob = file.slice(
      i * session.chunkSize,
      Math.min(file.size, (i + 1) * session.chunkSize),
    );
    for (let attempt = 1; ; attempt++) {
      try {
        await putChunk(
          session.id,
          i,
          blob,
          (loaded) => opts.onProgress?.((sent + loaded) / file.size),
          opts.signal,
        );
        break;
      } catch (e) {
        if (
          opts.signal?.aborted ||
          attempt >= 4 ||
          (e instanceof ApiClientError && e.status >= 400 && e.status < 500 && e.status !== 429)
        )
          throw e;
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
      }
    }
    sent += blob.size;
    opts.onProgress?.(sent / file.size);
  }
  try {
    const result = await apiFetch<UploadResult>(`/documents/uploads/${session.id}/complete`, {
      body: { readNow: opts.readNow },
    });
    remember(k, null);
    return result;
  } catch (e) {
    // The server checked the file and said no (wrong type, too many pages…): start fresh next time.
    if (e instanceof ApiClientError && e.status >= 400 && e.status < 500) remember(k, null);
    throw e;
  }
}
