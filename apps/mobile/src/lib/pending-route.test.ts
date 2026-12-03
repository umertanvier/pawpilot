import { describe, expect, it } from 'vitest';
import { rememberRoute, routeFromUrl, takePendingRoute } from './pending-route';

describe('links that open the app before it is ready', () => {
  it('turns app and web links into in-app paths', () => {
    expect(routeFromUrl('pawpilot://pet/123/emergency-card')).toBe('/pet/123/emergency-card');
    expect(routeFromUrl('pawpilot://claim/9?tab=docs')).toBe('/claim/9?tab=docs');
    expect(routeFromUrl('https://app.example.com/pet/123')).toBe('/pet/123');
    expect(routeFromUrl('exp://192.168.0.5:8081/--/pet/1')).toBe('/pet/1');
  });
  it('ignores the start, sign-in and auth-callback screens', () => {
    for (const u of [
      'pawpilot://',
      'https://x.com/',
      'pawpilot://sign-in',
      'https://x.com/auth/callback?code=1',
      'pawpilot://welcome',
    ])
      expect(routeFromUrl(u)).toBeNull();
  });
  it('is used once', () => {
    rememberRoute('pawpilot://search');
    expect(takePendingRoute()).toBe('/search');
    expect(takePendingRoute()).toBeNull();
  });
});
