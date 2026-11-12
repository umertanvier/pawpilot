import { AppError, MAX_SCAN_PAGE_BYTES, UPLOAD_CHUNK_BYTES } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { readRawBody } from '@/server/http';
import { putChunk } from '@/server/services/uploads';

export const maxDuration = 60;

/** One piece of the file (raw bytes). Sending the same piece twice is harmless. */
export const PUT = apiRoute(
  { auth: 'required', rateLimit: { name: 'uploadChunk', by: 'user' } },
  async ({ auth, params, req }) => {
    const index = Number(params.index);
    if (!/^\d{1,3}$/.test(params.index ?? '')) throw new AppError('NOT_FOUND');
    const bytes = await readRawBody(req, Math.max(UPLOAD_CHUNK_BYTES, MAX_SCAN_PAGE_BYTES));
    return putChunk(auth!, parseId(params.id), index, bytes);
  },
);
