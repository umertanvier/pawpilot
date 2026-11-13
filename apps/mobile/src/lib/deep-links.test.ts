import { describe, expect, it } from 'vitest';
import { appPathFor } from './deep-links';

describe('notification links open the right app screen', () => {
  it('maps website paths to app routes', () => {
    expect(appPathFor('/pets/p1/health/medications/m1')).toEqual({
      pathname: '/medication/[id]',
      params: { id: 'm1' },
    });
    expect(appPathFor('/pets/p1/health?tab=vaccinations')).toEqual({
      pathname: '/pet/[id]/health',
      params: { id: 'p1', tab: 'vaccinations' },
    });
    expect(appPathFor('/pets/p1/health')).toEqual({
      pathname: '/pet/[id]/health',
      params: { id: 'p1', tab: 'timeline' },
    });
    expect(appPathFor('/inbox/d1/review')).toEqual({
      pathname: '/document/[id]/review',
      params: { id: 'd1' },
    });
    expect(appPathFor('/inbox/d1')).toEqual({ pathname: '/document/[id]', params: { id: 'd1' } });
    expect(appPathFor('/calendar?date=2026-11-20')).toEqual({
      pathname: '/calendar',
      params: { date: '2026-11-20' },
    });
    expect(appPathFor('/something/else')).toBe('/notifications');
    expect(appPathFor(null)).toBeNull();
  });
});
