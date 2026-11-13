import { appointmentCreateSchema } from '@pawpilot/shared';
import { NextResponse } from 'next/server';
import { apiRoute, parseId } from '@/server/api';
import { createAppointment, listAppointments } from '@/server/services/care';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const sp = new URL(req.url).searchParams;
  const petId = sp.get('petId');
  return {
    data: await listAppointments(auth!, {
      petId: petId ? parseId(petId) : undefined,
      upcoming: sp.get('upcoming') === 'true',
    }),
  };
});

export const POST = apiRoute(
  { auth: 'required', body: appointmentCreateSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body }) =>
    NextResponse.json(await createAppointment(auth!, body), { status: 201 }),
);
