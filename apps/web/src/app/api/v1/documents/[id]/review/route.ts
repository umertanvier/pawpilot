import { reviewSubmitSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { submitReview } from '@/server/services/review';

/** Save the person's decisions (confirm / correct / reject). Only confirmed details become records. */
export const POST = apiRoute(
  { auth: 'required', body: reviewSubmitSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params, body }) => submitReview(auth!, parseId(params.id), body),
);
