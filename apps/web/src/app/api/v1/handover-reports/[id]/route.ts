import { handoverUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteReport, getReport, updateReport } from '@/server/services/household-reports';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getReport(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: handoverUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateReport(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteReport(auth!, parseId(params.id));
  return { ok: true };
});
