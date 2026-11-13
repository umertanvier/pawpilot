import { healthRecordUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteHealthRecord, getHealthRecord, updateHealthRecord } from '@/server/services/health';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getHealthRecord(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: healthRecordUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateHealthRecord(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteHealthRecord(auth!, parseId(params.id));
  return { ok: true };
});
