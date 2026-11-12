import { apiRoute, parseId } from '@/server/api';
import { kickJobs } from '@/server/jobs/runner';
import { requestRead } from '@/server/services/document-ai';
import { getDocument } from '@/server/services/documents';

/** Ask PawPilot to read the document with AI (or try again after a failure). Uses one monthly read. */
export const POST = apiRoute(
  { auth: 'required', rateLimit: { name: 'aiRead', by: 'user' } },
  async ({ auth, params }) => {
    const id = parseId(params.id);
    await requestRead(auth!, id);
    kickJobs();
    return getDocument(auth!, id);
  },
);
