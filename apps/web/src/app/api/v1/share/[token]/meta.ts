/** What the access log keeps about a visitor: a truncated IP and the browser's first word. */
export function shareMeta(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim();
  const prefix = ip.includes(':')
    ? ip.split(':').slice(0, 3).join(':') + '::'
    : ip
      ? ip.split('.').slice(0, 3).join('.') + '.0'
      : null;
  return { ip: prefix, userAgent: req.headers.get('user-agent')?.split(' ')[0] ?? null };
}
