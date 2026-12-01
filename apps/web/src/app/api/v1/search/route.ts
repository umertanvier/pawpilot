import { searchQuerySchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { search } from '@/server/services/search';

/** Search everything you can see (M21). `natural=true` understands everyday wording (Plus and Family). */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'search', by: 'user' } },
  async ({ auth, req }) =>
    search(auth!, searchQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams))),
);
