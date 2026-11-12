import { supportRequestSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute } from '@/server/api';
import { createSupportRequest } from '@/server/services/support';

export const POST = apiRoute(
  { auth: 'optional', body: supportRequestSchema, rateLimit: { name: 'support', by: 'ip' } },
  async ({ auth, body }) =>
    NextResponse.json(
      {
        ...(await createSupportRequest(auth, body)),
        message: 'Thanks — we received your message.',
      },
      { status: 201 },
    ),
);
