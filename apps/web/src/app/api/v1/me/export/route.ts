import { exportRequestSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { fileResponse } from '@/server/http';
import { exportMyData } from '@/server/services/data-export';

export const maxDuration = 120;

/** Download my data (M26-25): a ZIP of everything you can see. Asks for your password first. */
export const POST = apiRoute(
  { auth: 'required', body: exportRequestSchema, rateLimit: { name: 'dataExport', by: 'user' } },
  async ({ auth, body }) => {
    const r = await exportMyData(auth!, body);
    return fileResponse(r.zip, 'application/zip', { download: r.filename, maxAgeSec: 0 });
  },
);
