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
  // Phase 7 — pet reports and checklists.
  m = path!.match(/^\/pets\/([^/]+)\/vet-visit\/([0-9a-f-]{36})$/);
  if (m) return { pathname: '/prep/[id]', params: { id: m[2]! } };
  m = path!.match(/^\/pets\/([^/]+)\/(checklists|emergency-card|passport|lost-pet|vet-visit)$/);
  if (m) return { pathname: `/pet/[id]/${m[2]}`, params: { id: m[1]! } };
  m = path!.match(/^\/pets\/([0-9a-f-]{36})$/);
  if (m) return { pathname: '/pet/[id]', params: { id: m[1]! } };
  if (path === '/search') return '/search';
  if (path === '/settings/subscription') return '/plan';
  m = path!.match(/^\/inbox\/([^/]+)\/review$/);
  if (m) return { pathname: '/document/[id]/review', params: { id: m[1]! } };
  m = path!.match(/^\/inbox\/([^/]+)$/);
  if (m) return { pathname: '/document/[id]', params: { id: m[1]! } };
  if (path === '/calendar')
    return { pathname: '/calendar', params: q.get('date') ? { date: q.get('date')! } : {} };
  m = path!.match(/^\/invite\/([A-Za-z0-9_-]+)$/);
  if (m) return { pathname: '/invitations', params: { token: m[1]! } };
  if (path === '/family/tasks' && q.get('task'))
    return { pathname: '/task/[id]', params: { id: q.get('task')! } };
  if (path === '/family/tasks') return '/tasks';
  if (path === '/family/sitter') return '/sitter-access';
  if (path === '/family/handover') return '/handover';
  if (path === '/family/activity') return '/activity';
  if (path === '/family' || path === '/dashboard') return '/family';
  if (path === '/sitter') return '/sitter';
  // Phase 6 — money.
  if (path === '/wallet/insurance' && q.get('claim'))
    return { pathname: '/claim/[id]', params: { id: q.get('claim')! } };
  if (path === '/wallet/insurance')
    return { pathname: '/insurance', params: q.get('policy') ? { policy: q.get('policy')! } : {} };
  if (path === '/wallet/expenses') return '/expenses';
  if (path === '/wallet/forecast') return '/forecast';
  if (path === '/wallet') return '/wallet';
  m = path!.match(/^\/vet-bills\/applications\/([^/]+)$/);
  if (m) return { pathname: '/application/[id]', params: { id: m[1]! } };
  m = path!.match(/^\/vet-bills\/estimates\/([0-9a-f-]{36})$/);
  if (m) return { pathname: '/estimate/[id]', params: { id: m[1]! } };
  if (path === '/vet-bills/applications') return '/applications';
  if (path === '/vet-bills/assistance') return '/assistance';
  if (path === '/vet-bills') return '/vet-bills';
  return '/notifications';
}

/** The token from a pasted invitation link (or a bare token); null when it isn't one. */
export function tokenFromLink(text: string): string | null {
  const t = text.trim();
  const m = t.match(/\/invite\/([A-Za-z0-9_-]{20,})/);
  if (m) return m[1]!;
  return /^[A-Za-z0-9_-]{20,}$/.test(t) ? t : null;
}
