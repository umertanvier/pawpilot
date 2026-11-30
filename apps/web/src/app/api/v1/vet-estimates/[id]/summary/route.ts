import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { billSummaryPdf } from '@/server/services/vet-bills';

/** A printable page: the bill explained, plus the questions to ask. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    const out = await billSummaryPdf(auth!, parseId(params.id));
    return fileResponse(out.bytes, 'application/pdf', { download: out.filename, maxAgeSec: 0 });
  },
);
