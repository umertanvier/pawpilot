import { uploadCompleteSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { kickJobs } from '@/server/jobs/runner';
import { completeUpload } from '@/server/services/uploads';

export const maxDuration = 120;

/** Put the pieces together, check the file, save it, look for duplicates, and (optionally) start AI reading. */
export const POST = apiRoute(
  { auth: 'required', body: uploadCompleteSchema, rateLimit: { name: 'upload', by: 'user' } },
  async ({ auth, params, body }) => {
    const r = await completeUpload(auth!, parseId(params.id), body);
    if (r.readStarted) kickJobs();
    return Response.json(r, { status: 201 });
  },
);
