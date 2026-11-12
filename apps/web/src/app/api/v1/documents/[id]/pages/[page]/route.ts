import { AppError } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { fileResponse } from '@/server/http';
import { readDocumentPage } from '@/server/services/documents';

export const maxDuration = 60;

/** One page of a document as a picture — the same viewer works on the website and in the apps. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  if (!/^\d{1,3}$/.test(params.page ?? '')) throw new AppError('NOT_FOUND');
  const jpeg = await readDocumentPage(auth!, parseId(params.id), Number(params.page));
  return fileResponse(jpeg, 'image/jpeg', { maxAgeSec: 86400 });
});
