import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { reportPdf } from '@/server/services/report-files';
import { getLostPack, reportFilename } from '@/server/services/reports';

export const maxDuration = 30;

/** The lost-pet flyer as a PDF to print. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    const { content } = await getLostPack(auth!, parseId(params.id));
    return fileResponse(await reportPdf(content), 'application/pdf', {
      download: reportFilename(content, 'pdf'),
      maxAgeSec: 0,
    });
  },
);
