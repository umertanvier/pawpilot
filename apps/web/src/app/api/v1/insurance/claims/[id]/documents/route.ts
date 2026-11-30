import { claimPackSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { claimCandidates, setClaimDocuments } from '@/server/services/insurance';

/** The pet's documents that could go in the pack (with a suggested role for each). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => ({
  data: await claimCandidates(auth!, parseId(params.id)),
}));
/** Choose and order the documents in the pack. */
export const PUT = apiRoute(
  { auth: 'required', body: claimPackSchema },
  async ({ auth, body, params }) => setClaimDocuments(auth!, parseId(params.id), body),
);
