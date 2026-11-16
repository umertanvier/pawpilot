import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { buildHandoverContent } from '@/server/services/household-reports';
import { handoverPdf } from '@/server/services/handover-pdf';

/** Live preview of the report (`?format=pdf` downloads it). */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params, req }) => {
    const content = await buildHandoverContent(auth!, parseId(params.id));
    if (new URL(req.url).searchParams.get('format') === 'pdf') {
      const name =
        content.title
          .replace(/[^A-Za-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .toLowerCase() || 'handover';
      return fileResponse(await handoverPdf(content), 'application/pdf', {
        download: `${name}.pdf`,
        maxAgeSec: 0,
      });
    }
    return content;
  },
);
