import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { claimPackPdf } from '@/server/services/insurance';

/** The Claim Pack as one PDF: cover, checklist, index, then each document. Never sent anywhere. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    const out = await claimPackPdf(auth!, parseId(params.id));
    return fileResponse(out.bytes, 'application/pdf', { download: out.filename, maxAgeSec: 0 });
  },
);
