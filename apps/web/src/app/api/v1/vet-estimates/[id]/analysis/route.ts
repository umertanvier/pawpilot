import { z } from 'zod';
import { apiRoute, parseId } from '@/server/api';
import { analyzeEstimate, latestAnalysis } from '@/server/services/vet-bills';

/** The latest plain-English explanation (null until one is made). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await latestAnalysis(auth!, parseId(params.id)),
}));
/** Explain the bill again — from the glossary, and with AI for unfamiliar lines when asked. */
export const POST = apiRoute(
  {
    auth: 'required',
    body: z.object({ useAi: z.boolean().default(false) }),
    rateLimit: { name: 'general', by: 'user' },
  },
  async ({ auth, body, params }) =>
    analyzeEstimate(auth!, parseId(params.id), { useAi: body.useAi }),
);
