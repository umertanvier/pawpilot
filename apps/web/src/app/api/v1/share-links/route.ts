import { apiRoute } from '@/server/api';
import { listAllShareLinks } from '@/server/services/reports';

/** Every share link you can manage (the owner sees the household's; others their own). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await listAllShareLinks(auth!),
}));
