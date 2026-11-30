import { apiRoute } from '@/server/api';
import { adminListReports } from '@/server/services/assistance';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await adminListReports(auth!),
}));
