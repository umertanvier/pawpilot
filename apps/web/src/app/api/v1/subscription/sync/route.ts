import { apiRoute } from '@/server/api';
import { syncSubscription } from '@/server/services/billing';

/** After buying or "Restore purchases": ask RevenueCat now instead of waiting for the webhook. */
export const POST = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth }) => syncSubscription(auth!),
);
