import { apiRoute, parseId } from '@/server/api';
import { reopenReview } from '@/server/services/review';

export const POST = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  reopenReview(auth!, parseId(params.id)),
);
