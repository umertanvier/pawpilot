import { apiRoute, parseId } from '@/server/api';
import { questionsFor } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  questionsFor(auth!, 'comparison', parseId(params.id)),
);
