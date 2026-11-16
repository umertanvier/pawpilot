import { AppError } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { MAX_IMAGE_BYTES } from '@/server/images';
import { readCompletionPhoto, setCompletionPhoto } from '@/server/services/tasks';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) => {
  const bytes = await readCompletionPhoto(auth!, parseId(params.id));
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'private, max-age=86400',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
    },
  });
});

/** Photo proof: raw JPG/PNG body, re-encoded on the server with location data removed. */
export const PUT = apiRoute(
  { auth: 'required', rateLimit: { name: 'upload', by: 'user' } },
  async ({ auth, params, req }) => {
    const len = Number(req.headers.get('content-length') ?? '0');
    if (len > MAX_IMAGE_BYTES)
      throw new AppError('PAYLOAD_TOO_LARGE', 'Photos must be 10 MB or smaller.');
    return setCompletionPhoto(auth!, parseId(params.id), new Uint8Array(await req.arrayBuffer()));
  },
);
