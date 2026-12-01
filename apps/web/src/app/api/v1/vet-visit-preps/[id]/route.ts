import { prepUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import {
  deletePrep,
  getPrep,
  prepCandidates,
  prepContent,
  prepLinks,
  updatePrep,
} from '@/server/services/reports';

/** One summary, with the report as it reads now, every item that could be in it, and its share links. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  const id = parseId(params.id);
  const [prep, content, candidates, shareLinks] = await Promise.all([
    getPrep(auth!, id),
    prepContent(auth!, id),
    prepCandidates(auth!, id),
    prepLinks(auth!, id),
  ]);
  return { ...prep, content, candidates, shareLinks };
});

export const PATCH = apiRoute(
  { auth: 'required', body: prepUpdateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => updatePrep(auth!, parseId(params.id), body),
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deletePrep(auth!, parseId(params.id));
  return { ok: true };
});
