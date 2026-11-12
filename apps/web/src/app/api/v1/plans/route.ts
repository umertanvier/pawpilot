import { PLANS, PLAN_CODES } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';

/** Public plan list. Final store prices are shown by the store; these are the proposed prices. */
export const GET = apiRoute({ auth: 'none' }, async () => ({
  data: PLAN_CODES.map((c) => PLANS[c]),
}));
