import { expenseQuerySchema, walletReportQuerySchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { fileResponse } from '@/server/http';
import { exportExpensesCsv, walletReportPdf } from '@/server/services/expenses';

/** `?format=csv` (spreadsheet) or `?format=pdf` (printable report), with the Wallet's filters. */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, req }) => {
    const params = Object.fromEntries(new URL(req.url).searchParams);
    const r = walletReportQuerySchema.parse(params);
    const stamp = new Date().toISOString().slice(0, 10);
    if (r.format === 'pdf')
      return fileResponse(await walletReportPdf(auth!, r), 'application/pdf', {
        download: `pet-expenses-${stamp}.pdf`,
        maxAgeSec: 0,
      });
    const csv = await exportExpensesCsv(auth!, expenseQuerySchema.parse(params));
    return fileResponse(new TextEncoder().encode(csv), 'text/csv; charset=utf-8', {
      download: `pet-expenses-${stamp}.csv`,
      maxAgeSec: 0,
    });
  },
);
