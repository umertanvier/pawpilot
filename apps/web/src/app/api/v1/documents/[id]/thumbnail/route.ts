import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { readDocumentThumbnail } from '@/server/services/documents';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  fileResponse(await readDocumentThumbnail(auth!, parseId(params.id)), 'image/jpeg', {
    maxAgeSec: 86400,
  }),
);
