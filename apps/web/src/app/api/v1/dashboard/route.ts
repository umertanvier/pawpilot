import { apiRoute } from '@/server/api';
import { getDashboard } from '@/server/services/dashboard';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => getDashboard(auth!));
