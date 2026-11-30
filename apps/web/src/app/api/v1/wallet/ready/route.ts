import { z } from 'zod';
import { apiRoute } from '@/server/api';
import { dismissReady, moneyReady } from '@/server/services/expenses';

/** Confirmed invoices, estimates and insurance details from the Care Inbox, ready to add. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => ({
  data: await moneyReady(
    auth!,
    z
      .object({ householdId: z.uuid().optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams)).householdId,
  ),
}));
/** "Not now" — hide it from Ready to add (the document stays in the Care Inbox). */
export const POST = apiRoute(
  {
    auth: 'required',
    body: z.object({ documentId: z.uuid(), kind: z.enum(['money', 'insurance']) }),
  },
  async ({ auth, body }) => {
    await dismissReady(auth!, body.documentId, body.kind);
    return { ok: true };
  },
);
