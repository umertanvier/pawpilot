import { timelineQuerySchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { fileResponse } from '@/server/http';
import { timeline, timelineCsv, timelinePdf, timelineTitle } from '@/server/services/health';

export const maxDuration = 30;

/** Health timeline. `?format=csv` or `?format=pdf` downloads the same (filtered) list. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, req }) => {
    const sp = Object.fromEntries(new URL(req.url).searchParams);
    const { format, ...rest } = sp;
    const q = timelineQuerySchema.parse(format ? { ...rest, limit: rest.limit ?? '500' } : rest);
    const entries = await timeline(auth!, q);
    if (format === 'csv' || format === 'pdf') {
      const meta = await timelineTitle(auth!, q.petId);
      const stamp = meta.today;
      const base = `${meta.fileStem}-health-timeline-${stamp}`;
      if (format === 'csv')
        return fileResponse(
          new TextEncoder().encode(timelineCsv(entries)),
          'text/csv; charset=utf-8',
          { download: `${base}.csv`, maxAgeSec: 0 },
        );
      return fileResponse(
        await timelinePdf(entries, meta.title, meta.timezone),
        'application/pdf',
        { download: `${base}.pdf`, maxAgeSec: 0 },
      );
    }
    return { data: entries };
  },
);
