import { occurrenceActionSchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { actOnOccurrence } from '@/server/services/reminders';

/** Mark one reminder moment done / skipped / snoozed, or undo that. Doses also write the dose log. */
export const POST = apiRoute(
  { auth: 'required', body: occurrenceActionSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => actOnOccurrence(auth!, body),
);
