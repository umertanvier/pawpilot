import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { billRescueOverview } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) =>
  billRescueOverview(
    auth!,
    z
      .object({ householdId: z.uuid().optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
);
