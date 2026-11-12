import { apiRoute } from '@/server/api';
import { documentHistory } from '@/server/services/documents';

/** Upload history: who uploaded, read, changed or deleted documents, and when. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const limit = Number(new URL(req.url).searchParams.get('limit') ?? '50') || 50;
  return { data: await documentHistory(auth!, limit) };
});
