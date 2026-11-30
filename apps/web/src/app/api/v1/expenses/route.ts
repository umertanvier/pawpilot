import { NextResponse } from 'next/server';
import { expenseCreateSchema, expenseQuerySchema } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { createExpense, listExpenses } from '@/server/services/expenses';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) =>
  listExpenses(auth!, expenseQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams))),
);
export const POST = apiRoute(
  { auth: 'required', body: expenseCreateSchema },
  async ({ auth, body }) => NextResponse.json(await createExpense(auth!, body), { status: 201 }),
);
