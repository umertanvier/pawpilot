import { activityQuerySchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { activityFeed } from '@/server/services/household-reports';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params, req }) => {
  const q = activityQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return activityFeed(auth!, parseId(params.id), q);
});
