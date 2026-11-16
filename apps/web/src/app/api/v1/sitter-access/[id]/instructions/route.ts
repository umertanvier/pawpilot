import { sitterInstructionsSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { getInstructions, saveInstructions } from '@/server/services/sitter';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getInstructions(auth!, parseId(params.id)),
);

export const PUT = apiRoute(
  { auth: 'required', body: sitterInstructionsSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => saveInstructions(auth!, parseId(params.id), body),
);
