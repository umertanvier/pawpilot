import { apiRoute } from '@/server/api';
import { getAiUsage } from '@/server/services/ai-usage';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => getAiUsage(auth!));
