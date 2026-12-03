/**
 * A link that opened the app before it was ready (still signing in, or signed out). The app
 * remembers it and goes there once the account and household have loaded, instead of Home.
 */
let pending: string | null = null;

const ENTRY = new Set(['', '/', '/index', '/sign-in', '/sign-up', '/welcome', '/forgot-password']);

/** Turn a link (pawpilot://pet/123?x=1 or https://…/pet/123) into an in-app path, or null. */
export function routeFromUrl(url: string): string | null {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)([^?#]*)(\?[^#]*)?/i.exec(url);
  if (!m) return null;
  const scheme = url.slice(0, url.indexOf(':')).toLowerCase();
  // Custom schemes put the first path segment where the host would be (pawpilot://pet/123);
  // web and Expo development links have a real host.
  let path = ['http', 'https', 'exp', 'exps'].includes(scheme)
    ? m[2] || '/'
    : `/${m[1] ?? ''}${m[2] ?? ''}`;
  path = path.replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
  if (path.startsWith('/--/')) path = path.slice(3); // Expo Go development links
  if (ENTRY.has(path) || path.startsWith('/auth/') || path.startsWith('/_')) return null;
  return `${path}${m[3] ?? ''}`;
}

export function rememberRoute(url: string | null) {
  const r = url ? routeFromUrl(url) : null;
  if (r) pending = r;
}

/** The remembered path, once (null if none). */
export function takePendingRoute(): string | null {
  const p = pending;
  pending = null;
  return p;
}

/**
 * Remember the link that started the app, before the router can replace it with the start
 * screen. Call once when the app's code loads.
 */
export function captureInitialRoute(getInitialUrl: () => Promise<string | null>) {
  const href = (globalThis as { location?: { href?: string } }).location?.href;
  if (href) rememberRoute(href);
  else
    void getInitialUrl()
      .then((u) => {
        if (!pending) rememberRoute(u);
      })
      .catch(() => {});
}
