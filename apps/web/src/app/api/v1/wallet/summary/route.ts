import { walletSummaryQuerySchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { walletSummary } from '@/server/services/expenses';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) =>
  walletSummary(
    auth!,
    walletSummaryQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams)),
  ),
);
