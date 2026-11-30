import { apiRoute, parseId } from '@/server/api';
import { refreshQuestions } from '@/server/services/vet-bills';

/** Re-suggest questions after the estimate changed; your own and answered ones are kept. */
export const POST = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  refreshQuestions(auth!, parseId(params.id)),
);
