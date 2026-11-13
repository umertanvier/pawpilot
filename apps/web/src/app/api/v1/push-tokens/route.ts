import { pushTokenRemoveSchema, pushTokenSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import {
  listDevices,
  registerPushToken,
  unregisterPushToken,
} from '@/server/services/notifications';

export const GET = apiRoute({ auth: 'required' }, async ({ auth }) => ({
  data: await listDevices(auth!),
}));

/** The phone app calls this after the person allows notifications. */
export const POST = apiRoute(
  { auth: 'required', body: pushTokenSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) =>
    NextResponse.json(await registerPushToken(auth!, body), { status: 201 }),
);

/** Sign-out on a phone, or "remove this device" in Settings. */
export const DELETE = apiRoute(
  { auth: 'required', body: pushTokenRemoveSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) => {
    await unregisterPushToken(auth!, body);
    return { ok: true };
  },
);
