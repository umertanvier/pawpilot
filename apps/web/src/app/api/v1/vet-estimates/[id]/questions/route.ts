import { apiRoute, parseId } from '@/server/api';
import { questionsFor } from '@/server/services/vet-bills';

/** The question list for this estimate (created with suggestions the first time). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  questionsFor(auth!, 'estimate', parseId(params.id)),
);
