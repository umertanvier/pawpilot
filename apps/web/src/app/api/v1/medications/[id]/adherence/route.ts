import { AppError, addDays, isIsoDate } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { adherenceCsv, adherenceWithZone, getMedication } from '@/server/services/medications';

/** Scheduled doses vs what was logged. `?from=YYYY-MM-DD&to=YYYY-MM-DD[&format=csv]`. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params, req }) => {
    const sp = new URL(req.url).searchParams;
    const id = parseId(params.id);
    const from = sp.get('from');
    const to = sp.get('to');
    if (!from || !to || !isIsoDate(from) || !isIsoDate(to) || to < from)
      throw new AppError('VALIDATION_FAILED', 'Choose a start and end date.');
    const med = await getMedication(auth!, id);
    if (from < addDays(to, -366))
      throw new AppError('VALIDATION_FAILED', 'Choose a period of up to one year.');
    const { rows, timezone } = await adherenceWithZone(auth!, id, { fromDate: from, toDate: to });
    if (sp.get('format') === 'csv') {
      const name =
        med.name
          .replace(/[^A-Za-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .toLowerCase() || 'medication';
      return fileResponse(
        new TextEncoder().encode(adherenceCsv(med, rows, timezone)),
        'text/csv; charset=utf-8',
        {
          download: `${name}-dose-history-${from}-to-${to}.csv`,
          maxAgeSec: 0,
        },
      );
    }
    return { data: rows };
  },
);
