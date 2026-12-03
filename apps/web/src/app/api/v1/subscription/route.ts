import { apiRoute } from '@/server/api';
import { getSubscription } from '@/server/services/billing';

/** The household's plan, its status in plain words, usage against limits, and read-only data. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => getSubscription(auth!));
