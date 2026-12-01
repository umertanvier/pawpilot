import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { reportPdf } from '@/server/services/report-files';
import {
  passportContent,
  reportFilename,
  requirePassportDownloads,
} from '@/server/services/reports';

export const maxDuration = 30;

/** The passport as a printable PDF (Plus and Family). */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    const id = parseId(params.id);
    await requirePassportDownloads(auth!, id);
    const content = await passportContent(auth!, id);
    return fileResponse(await reportPdf(content), 'application/pdf', {
      download: reportFilename(content, 'pdf'),
      maxAgeSec: 0,
    });
  },
);
