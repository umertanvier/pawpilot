import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { readDocumentFile } from '@/server/services/documents';

/** Download the original file (after a permission check). */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  const f = await readDocumentFile(auth!, parseId(params.id));
  return fileResponse(f.bytes, f.mime, { download: f.filename, maxAgeSec: 0 });
});
