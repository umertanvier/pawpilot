import { z } from 'zod';
import { apiRoute, parseId } from '@/server/api';
import { setCategoryArchived } from '@/server/services/expenses';

export const PATCH = apiRoute(
  { auth: 'required', body: z.object({ archived: z.boolean() }) },
  async ({ auth, body, params }) => setCategoryArchived(auth!, parseId(params.id), body.archived),
);
