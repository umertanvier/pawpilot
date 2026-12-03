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
  });
  it('maps Phase 5 household links', () => {
    expect(appPathFor('/family/tasks?task=t1')).toEqual({
      pathname: '/task/[id]',
      params: { id: 't1' },
    });
    expect(appPathFor('/family/tasks')).toBe('/tasks');
    expect(appPathFor('/family')).toBe('/family');
    expect(appPathFor('/family/sitter')).toBe('/sitter-access');
    expect(appPathFor('/sitter')).toBe('/sitter');
    expect(appPathFor('/invite/abcdefghijklmnopqrstuvwxyz0123456789')).toEqual({
      pathname: '/invitations',
      params: { token: 'abcdefghijklmnopqrstuvwxyz0123456789' },
    });
    expect(appPathFor(null)).toBeNull();
  });
  it('maps Phase 6 money links', () => {
    expect(appPathFor('/wallet/insurance?policy=p1')).toEqual({
      pathname: '/insurance',
      params: { policy: 'p1' },
    });
    expect(appPathFor('/vet-bills/applications/a1')).toEqual({
      pathname: '/application/[id]',
      params: { id: 'a1' },
    });
    expect(appPathFor('/vet-bills/estimates/0b9b6f2e-1d2c-4f7a-9c1e-2a3b4c5d6e7f')).toEqual({
      pathname: '/estimate/[id]',
      params: { id: '0b9b6f2e-1d2c-4f7a-9c1e-2a3b4c5d6e7f' },
    });
    expect(appPathFor('/wallet')).toBe('/wallet');
    expect(appPathFor('/vet-bills/assistance')).toBe('/assistance');
  });
  it('maps Phase 7 report, checklist and search links', () => {
    const pet = '11111111-1111-4111-8111-111111111111';
    const prep = '22222222-2222-4222-8222-222222222222';
    expect(appPathFor(`/pets/${pet}/checklists`)).toEqual({
      pathname: '/pet/[id]/checklists',
      params: { id: pet },
    });
    expect(appPathFor(`/pets/${pet}/emergency-card`)).toEqual({
      pathname: '/pet/[id]/emergency-card',
      params: { id: pet },
    });
    expect(appPathFor(`/pets/${pet}/vet-visit/${prep}`)).toEqual({
      pathname: '/prep/[id]',
      params: { id: prep },
    });
    expect(appPathFor(`/pets/${pet}`)).toEqual({ pathname: '/pet/[id]', params: { id: pet } });
    expect(appPathFor('/wallet/insurance?claim=c1')).toEqual({
      pathname: '/claim/[id]',
      params: { id: 'c1' },
    });
    expect(appPathFor('/search')).toBe('/search');
    expect(appPathFor('/settings/subscription')).toBe('/plan');
  });
});
