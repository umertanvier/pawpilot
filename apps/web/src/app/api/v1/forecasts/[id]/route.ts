import { forecastUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteForecast, getForecast, updateForecast } from '@/server/services/forecast';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getForecast(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: forecastUpdateSchema },
  async ({ auth, body, params }) => updateForecast(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteForecast(auth!, parseId(params.id));
  return { ok: true };
});
