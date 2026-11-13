import { medicationStatusSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { setMedicationStatus } from '@/server/services/medications';

/** Stop (discontinued / completed) or restart a medication. History is kept either way. */
export const POST = apiRoute(
  { auth: 'required', body: medicationStatusSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => setMedicationStatus(auth!, parseId(params.id), body),
);
