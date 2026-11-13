import { appointmentUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteAppointment, getAppointment, updateAppointment } from '@/server/services/care';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getAppointment(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: appointmentUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateAppointment(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteAppointment(auth!, parseId(params.id));
  return { ok: true };
});
