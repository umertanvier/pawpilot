import { apiRoute, parseId } from '@/server/api';
import { setArchived } from '@/server/services/pets';

export const POST = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  setArchived(auth!, parseId(params.id), false),
);
