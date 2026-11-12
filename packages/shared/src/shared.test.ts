import { describe, expect, it } from 'vitest';
import {
  AppError,
  PLANS,
  PLAN_CODES,
  ROLE_TEMPLATES,
  accountDeletionSchema,
  fieldErrors,
  hasPermission,
  isValidTimeZone,
  normalizePermissions,
  passwordStrength,
  signUpSchema,
  supportRequestSchema,
  updateProfileSchema,
} from './index';

describe('signUpSchema', () => {
  const valid = {
    fullName: '  Maria Garcia ',
    email: ' Maria@Example.COM ',
    password: 'correct horse battery',
    ageConfirmed: true,
    termsAccepted: true,
  };

  it('accepts valid input and normalizes email/name', () => {
    const r = signUpSchema.parse(valid);
    expect(r.email).toBe('maria@example.com');
    expect(r.fullName).toBe('Maria Garcia');
  });

  it('rejects short passwords with a plain-English message', () => {
    const r = signUpSchema.safeParse({ ...valid, password: 'short' });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).password).toMatch(/at least 10/);
  });

  it('requires 18+ confirmation and terms acceptance', () => {
    const r = signUpSchema.safeParse({ ...valid, ageConfirmed: false, termsAccepted: false });
    expect(r.success).toBe(false);
    if (!r.success) {
      const f = fieldErrors(r.error);
      expect(f.ageConfirmed).toMatch(/18/);
      expect(f.termsAccepted).toBeDefined();
    }
  });

  it('rejects invalid email', () => {
    expect(signUpSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
  });
});

describe('updateProfileSchema', () => {
  it('validates time zones and ZIP codes', () => {
    expect(updateProfileSchema.safeParse({ timezone: 'America/Chicago' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ timezone: 'Mars/Olympus' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ zipCode: '1234' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ zipCode: '60601' }).success).toBe(true);
  });
});

describe('accountDeletionSchema', () => {
  it('requires typing DELETE', () => {
    expect(accountDeletionSchema.safeParse({ confirmText: 'delete' }).success).toBe(false);
    expect(accountDeletionSchema.safeParse({ confirmText: 'DELETE' }).success).toBe(true);
  });
});

describe('supportRequestSchema', () => {
  it('rejects bots that fill the honeypot', () => {
    const r = supportRequestSchema.safeParse({
      type: 'contact',
      email: 'a@b.co',
      subject: 'Hello',
      message: 'This is a real message.',
      website: 'spam.example',
    });
    expect(r.success).toBe(false);
  });
});

describe('plans', () => {
  it('defines every plan code with increasing limits', () => {
    expect(Object.keys(PLANS).sort()).toEqual([...PLAN_CODES].sort());
    expect(PLANS.free.limits.maxPets).toBe(1);
    expect(PLANS.plus.limits.maxPets).toBeGreaterThan(PLANS.free.limits.maxPets);
    expect(PLANS.family.limits.maxPets).toBeGreaterThan(PLANS.plus.limits.maxPets);
    expect(PLANS.family.features.sitterMode).toBe(true);
    expect(PLANS.plus.features.sitterMode).toBe(false);
  });

  it('keeps the Emergency Card available on every plan', () => {
    for (const code of PLAN_CODES) expect(PLANS[code].features.emergencyCard).toBe(true);
  });
});

describe('permissions', () => {
  it('owner has every permission', () => {
    expect(hasPermission('owner', null, 'manage_expenses')).toBe(true);
  });

  it('sitter template is least-privilege', () => {
    const s = ROLE_TEMPLATES.sitter;
    expect(s.view).toBe(true);
    expect(s.complete_tasks).toBe(true);
    expect(s.view_expenses).toBe(false);
    expect(s.view_documents).toBe(false);
    expect(s.invite).toBe(false);
  });

  it('managing implies viewing', () => {
    const f = normalizePermissions({ manage_documents: true, manage_expenses: true });
    expect(f.view_documents).toBe(true);
    expect(f.view_expenses).toBe(true);
    expect(f.view).toBe(true);
  });

  it('non-owner without flags has no access', () => {
    expect(hasPermission('family', null, 'view')).toBe(false);
  });
});

describe('time zones', () => {
  it('recognizes IANA zones', () => {
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('AppError', () => {
  it('maps codes to HTTP status and safe body', () => {
    const e = new AppError('NOT_FOUND');
    expect(e.status).toBe(404);
    expect(e.toBody('req_1')).toEqual({
      error: { code: 'NOT_FOUND', message: "We couldn't find that.", requestId: 'req_1' },
    });
  });
});

describe('passwordStrength', () => {
  it('grades passwords', () => {
    expect(passwordStrength('short')).toBe('too_short');
    expect(passwordStrength('password123')).toBe('weak');
    expect(passwordStrength('Sunny-Biscuit-42')).toBe('strong');
  });
});
