import { expenseUpdateSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { deleteExpense, getExpense, updateExpense } from '@/server/services/expenses';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getExpense(auth!, parseId(params.id)),
);
export const PATCH = apiRoute(
  { auth: 'required', body: expenseUpdateSchema },
  async ({ auth, body, params }) => updateExpense(auth!, parseId(params.id), body),
);
export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  await deleteExpense(auth!, parseId(params.id));
  return { ok: true };
});
