import 'server-only';
import { AppError } from '@pawpilot/shared';
import { createAdminClient } from './supabase';

/**
 * Private file storage (DATABASE_DESIGN.md §7). All buckets are private and clients never
 * touch them directly: the server checks permission, then reads/writes here.
 */
export type Bucket =
  | 'pet-documents'
  | 'pet-photos'
  | 'avatars'
  | 'task-photos'
  | 'reports'
  | 'support'
  | 'upload-parts';

export interface FileStore {
  put(bucket: Bucket, path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(bucket: Bucket, path: string): Promise<Uint8Array | null>;
  remove(bucket: Bucket, paths: string[]): Promise<void>;
}

const supabaseStore: FileStore = {
  async put(bucket, path, bytes, contentType) {
    const { error } = await createAdminClient()
      .storage.from(bucket)
      .upload(path, bytes, { contentType, upsert: true, cacheControl: '0' });
    if (error)
      throw new AppError('UPSTREAM_UNAVAILABLE', 'We couldn’t save that file. Please try again.');
  },
  async get(bucket, path) {
    const { data, error } = await createAdminClient().storage.from(bucket).download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  },
  async remove(bucket, paths) {
    if (!paths.length) return;
    await createAdminClient().storage.from(bucket).remove(paths);
  },
};

let store: FileStore = supabaseStore;

export function fileStore(): FileStore {
  return store;
}

/** Tests only: swap in an in-memory store. */
export function setFileStoreForTests(s: FileStore | null) {
  store = s ?? supabaseStore;
}

export function memoryFileStore(): FileStore & {
  files: Map<string, { bytes: Uint8Array; contentType: string }>;
} {
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    files,
    async put(bucket, path, bytes, contentType) {
      files.set(`${bucket}/${path}`, { bytes, contentType });
    },
    async get(bucket, path) {
      return files.get(`${bucket}/${path}`)?.bytes ?? null;
    },
    async remove(bucket, paths) {
      for (const p of paths) files.delete(`${bucket}/${p}`);
    },
  };
}
