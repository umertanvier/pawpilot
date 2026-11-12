import { AppError } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { MAX_IMAGE_BYTES } from '@/server/images';
import { readPetPhoto, removePetPhoto, setPetPhoto } from '@/server/services/pets';

/** Streams the photo after a permission check. Private cache only; URL is versioned. */
export const GET = apiRoute({ auth: 'required' }, async ({ auth, params, req }) => {
  const size = new URL(req.url).searchParams.get('size') === 'large' ? 'large' : 'thumb';
  const bytes = await readPetPhoto(auth!, parseId(params.id), size);
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'private, max-age=86400',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
    },
  });
});

/** Upload: raw JPG/PNG body (the apps shrink photos first). Re-encoded server-side. */
export const PUT = apiRoute(
  { auth: 'required', rateLimit: { name: 'upload', by: 'user' } },
  async ({ auth, params, req }) => {
    const len = Number(req.headers.get('content-length') ?? '0');
    if (len > MAX_IMAGE_BYTES)
      throw new AppError('PAYLOAD_TOO_LARGE', 'Photos must be 10 MB or smaller.');
    const buf = new Uint8Array(await req.arrayBuffer());
    return setPetPhoto(auth!, parseId(params.id), buf);
  },
);

export const DELETE = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  removePetPhoto(auth!, parseId(params.id)),
);
