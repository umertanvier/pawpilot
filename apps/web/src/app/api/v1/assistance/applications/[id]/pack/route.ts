import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { applicationPackPdf } from '@/server/services/assistance';

/** One PDF of the application's documents, for you to send yourself. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    const out = await applicationPackPdf(auth!, parseId(params.id));
    return fileResponse(out.bytes, 'application/pdf', { download: out.filename, maxAgeSec: 0 });
  },
);
