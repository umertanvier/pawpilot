import { apiRoute, parseId } from '@/server/api';
import { forecastSuggestions } from '@/server/services/forecast';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await forecastSuggestions(auth!, parseId(params.id)),
}));
