import { createHouseholdSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { AppError } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { renameHousehold } from '@/server/services/households';

const body = createHouseholdSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update.');

export const PATCH = apiRoute(
  { auth: 'required', body, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => {
    const id = z.uuid().safeParse(params.id);
    if (!id.success) throw new AppError('NOT_FOUND');
    return renameHousehold(auth!, id.data, body);
  },
);
