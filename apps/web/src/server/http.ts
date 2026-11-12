import 'server-only';
import { AppError } from '@pawpilot/shared';

/** A private file response: never cached by shared caches, never sniffed as something else. */
export function fileResponse(
  bytes: Uint8Array,
  contentType: string,
  opts: { download?: string; maxAgeSec?: number } = {},
): Response {
  const headers: Record<string, string> = {
    'content-type': contentType,
    'cache-control': `private, max-age=${opts.maxAgeSec ?? 3600}`,
    'x-content-type-options': 'nosniff',
    'content-security-policy':
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  };
  if (opts.download) {
    const ascii = opts.download.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    headers['content-disposition'] =
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(opts.download)}`;
  } else headers['content-disposition'] = 'inline';
  return new Response(bytes as unknown as BodyInit, { headers });
}

/** Read a raw request body, refusing anything larger than `max` bytes. */
export async function readRawBody(req: Request, max: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > max)
    throw new AppError('PAYLOAD_TOO_LARGE', 'That piece of the file is too large.');
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new AppError('PAYLOAD_TOO_LARGE', 'That piece of the file is too large.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}
