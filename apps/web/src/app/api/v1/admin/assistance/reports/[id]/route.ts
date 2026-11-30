import { z } from 'zod';
import { apiRoute, parseId } from '@/server/api';
import { adminResolveReport } from '@/server/services/assistance';

export const POST = apiRoute(
  { auth: 'required', body: z.object({ status: z.enum(['resolved', 'dismissed']) }) },
  async ({ auth, body, params }) => {
    await adminResolveReport(auth!, parseId(params.id), body.status);
    return { ok: true };
  },
);
