import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { billDocumentCandidates } from '@/server/services/vet-bills';

/** Confirmed estimates and bills that can be opened in Vet Bill Rescue. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await billDocumentCandidates(
    auth!,
    z
      .object({ householdId: z.uuid().optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
}));
