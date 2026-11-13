import { apiRoute, parseId } from '@/server/api';
import { listReadyToAdd } from '@/server/services/imports';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const petId = new URL(req.url).searchParams.get('petId');
  return { data: await listReadyToAdd(auth!, petId ? parseId(petId) : undefined) };
});
