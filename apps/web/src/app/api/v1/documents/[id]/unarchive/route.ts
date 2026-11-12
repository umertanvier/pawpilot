import { apiRoute, parseId } from '@/server/api';
import { setDocumentArchived } from '@/server/services/documents';

export const POST = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  setDocumentArchived(auth!, parseId(params.id), false),
);
