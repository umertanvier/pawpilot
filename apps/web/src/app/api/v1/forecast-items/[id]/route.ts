import { forecastItemUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteForecastItem, updateForecastItem } from '@/server/services/forecast';

export const PATCH = apiRoute(
  { auth: 'required', body: forecastItemUpdateSchema },
  async ({ auth, body, params }) => updateForecastItem(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  deleteForecastItem(auth!, parseId(params.id)),
);
