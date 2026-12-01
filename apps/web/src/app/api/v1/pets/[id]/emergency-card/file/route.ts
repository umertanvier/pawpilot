import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { cardPng, reportPdf } from '@/server/services/report-files';
import { getCard, reportFilename } from '@/server/services/reports';

export const maxDuration = 30;

/** The card as a PDF to print (`?format=pdf`, default) or a PNG image for a phone (`?format=png`). */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params, req }) => {
    const { content } = await getCard(auth!, parseId(params.id));
    if (new URL(req.url).searchParams.get('format') === 'png')
      return fileResponse(await cardPng(content), 'image/png', {
        download: reportFilename(content, 'png'),
        maxAgeSec: 0,
      });
    return fileResponse(await reportPdf(content), 'application/pdf', {
      download: reportFilename(content, 'pdf'),
      maxAgeSec: 0,
    });
  },
);
