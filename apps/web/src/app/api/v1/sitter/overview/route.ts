import { apiRoute } from '@/server/api';
import { sitterOverview } from '@/server/services/sitter';

/** Everything a sitter needs, only while their access window is open (null otherwise). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await sitterOverview(auth!),
}));
