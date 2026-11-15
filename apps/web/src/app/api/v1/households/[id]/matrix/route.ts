import { apiRoute, parseId } from '@/server/api';
import { responsibilityMatrix } from '@/server/services/household-reports';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params, req }) => {
  const petId = new URL(req.url).searchParams.get('petId');
  return responsibilityMatrix(auth!, parseId(params.id), petId ? parseId(petId) : undefined);
});
