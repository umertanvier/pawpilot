import { applicationDocumentsSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { setApplicationDocuments } from '@/server/services/assistance';

export const PUT = apiRoute(
  { auth: 'required', body: applicationDocumentsSchema },
  async ({ auth, body, params }) => setApplicationDocuments(auth!, parseId(params.id), body),
);
