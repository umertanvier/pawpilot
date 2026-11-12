import { documentListQuerySchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { listDocuments } from '@/server/services/documents';

/** Care Inbox: search, filter, sort and page through documents you can see. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  return listDocuments(auth!, documentListQuerySchema.parse(params));
});
