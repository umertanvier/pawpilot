import { AppError } from '@pawpilot/shared';
import { apiRoute } from '@/server/api';
import { MAX_IMAGE_BYTES } from '@/server/images';
import { readAvatar, removeAvatar, setAvatar } from '@/server/services/profile';

/** Your profile photo. Private: only served to you, after sign-in. URL is versioned. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, req }) => {
  const size = new URL(req.url).searchParams.get('size') === 'large' ? 'large' : 'thumb';
  const bytes = await readAvatar(auth!, size);
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'private, max-age=86400',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
    },
  });
});

/** Upload: raw JPG/PNG body. Re-encoded server-side; location details removed. */
export const PUT = apiRoute(
  { auth: 'required', rateLimit: { name: 'upload', by: 'user' } },
  async ({ auth, req }) => {
    const len = Number(req.headers.get('content-length') ?? '0');
    if (len > MAX_IMAGE_BYTES)
      throw new AppError('PAYLOAD_TOO_LARGE', 'Photos must be 10 MB or smaller.');
    return setAvatar(auth!, new Uint8Array(await req.arrayBuffer()));
  },
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth }) => removeAvatar(auth!));
