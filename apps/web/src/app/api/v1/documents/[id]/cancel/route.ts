import { apiRoute, parseId } from '@/server/api';
import { cancelRead } from '@/server/services/document-ai';
import { getDocument } from '@/server/services/documents';

/** Stop AI reading. If it hadn't started, the monthly read is given back. */
export const POST = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  const id = parseId(params.id);
  await cancelRead(auth!, id);
  return getDocument(auth!, id);
});
