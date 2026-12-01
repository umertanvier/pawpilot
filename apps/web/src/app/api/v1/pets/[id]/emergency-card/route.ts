import { cardUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { getCard, updateCard } from '@/server/services/reports';

/** The Emergency Pet Card (M15). Everyone who can see the pet can read it. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getCard(auth!, parseId(params.id)),
);

export const PATCH = apiRoute(
  { auth: 'required', body: cardUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updateCard(auth!, parseId(params.id), body),
);
