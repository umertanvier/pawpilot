import { uploadStartSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { startUpload } from '@/server/services/uploads';

/** Start a (resumable) upload. The file itself is sent in pieces to …/chunks/:index. */
export const POST = apiRoute(
  { auth: 'required', body: uploadStartSchema, rateLimit: { name: 'upload', by: 'user' } },
  async ({ auth, body }) => Response.json(await startUpload(auth!, body), { status: 201 }),
);
