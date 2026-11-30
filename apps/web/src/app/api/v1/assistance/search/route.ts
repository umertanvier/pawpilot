import { assistanceSearchSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { searchPrograms } from '@/server/services/assistance';

/** Verified programs that may help near a ZIP code. `types` may repeat (?types=a&types=b). */
export const GET = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, req }) => {
    const sp = new URL(req.url).searchParams;
    const types = sp
      .getAll('types')
      .flatMap((t) => t.split(','))
      .filter(Boolean);
    return searchPrograms(
      auth!,
      assistanceSearchSchema.parse({
        ...Object.fromEntries(sp),
        types: types.length ? types : undefined,
      }),
    );
  },
);
