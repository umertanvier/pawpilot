/** Pure mapping from the website paths used in notifications to app screens (no native imports). */
export type AppRoute = string | { pathname: string; params: Record<string, string> };

/** Website paths in notifications → app screens. */
export function appPathFor(link: string | null | undefined): AppRoute | null {
  if (!link) return null;
  const [path, query = ''] = link.split('?');
  const q = new URLSearchParams(query);
  let m = path!.match(/^\/pets\/([^/]+)\/health\/medications\/([^/]+)$/);
  if (m) return { pathname: '/medication/[id]', params: { id: m[2]! } };
  m = path!.match(/^\/pets\/([^/]+)\/health$/);
  if (m)
    return { pathname: '/pet/[id]/health', params: { id: m[1]!, tab: q.get('tab') ?? 'timeline' } };
  m = path!.match(/^\/inbox\/([^/]+)\/review$/);
  if (m) return { pathname: '/document/[id]/review', params: { id: m[1]! } };
  m = path!.match(/^\/inbox\/([^/]+)$/);
  if (m) return { pathname: '/document/[id]', params: { id: m[1]! } };
  if (path === '/calendar')
    return { pathname: '/calendar', params: q.get('date') ? { date: q.get('date')! } : {} };
  return '/notifications';
}
