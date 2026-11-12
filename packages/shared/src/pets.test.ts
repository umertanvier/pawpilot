import { describe, expect, it } from 'vitest';
import {
  contactInputSchema,
  convertWeight,
  estimatedBirthMonth,
  fieldErrors,
  formatAge,
  petCreateSchema,
  petUpdateSchema,
  todayIn,
  weightInputSchema,
} from './index';

describe('petCreateSchema', () => {
  it('accepts a minimal pet and fills defaults', () => {
    const p = petCreateSchema.parse({ name: ' Biscuit ', species: 'dog' });
    expect(p).toMatchObject({ name: 'Biscuit', species: 'dog' });
    expect(p.breed).toBeUndefined();
    expect(p.allergies).toBeUndefined();
  });

  it('requires a name and species with friendly messages', () => {
    const r = petCreateSchema.safeParse({ name: '', species: 'rabbit' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const f = fieldErrors(r.error);
      expect(f.name).toMatch(/name/);
      expect(f.species).toMatch(/dog or cat/);
    }
  });

  it('rejects future birth dates and birth date + estimated age together', () => {
    const r = petCreateSchema.safeParse({ name: 'A', species: 'cat', dateOfBirth: '2999-01-01' });
    expect(r.success).toBe(false);
    const r2 = petCreateSchema.safeParse({
      name: 'A',
      species: 'cat',
      dateOfBirth: '2020-01-01',
      estimatedAge: { years: 3, months: 0 },
    });
    expect(r2.success).toBe(false);
  });

  it('rejects impossible dates', () => {
    expect(
      petCreateSchema.safeParse({ name: 'A', species: 'cat', dateOfBirth: '2021-02-30' }).success,
    ).toBe(false);
  });

  it('rejects adoption before birth', () => {
    const r = petCreateSchema.safeParse({
      name: 'A',
      species: 'dog',
      dateOfBirth: '2022-05-01',
      adoptionDate: '2021-01-01',
    });
    expect(r.success).toBe(false);
  });

  it('normalizes microchip numbers and de-duplicates allergy lists', () => {
    const p = petCreateSchema.parse({
      name: 'A',
      species: 'dog',
      microchipNumber: '985 112-000123456',
      allergies: ['Chicken', 'Chicken', ' Beef '],
    });
    expect(p.microchipNumber).toBe('985112000123456');
    expect(p.allergies).toEqual(['Chicken', 'Beef']);
  });
});

describe('petUpdateSchema', () => {
  it('allows partial updates and leaves absent fields undefined', () => {
    const p = petUpdateSchema.parse({ color: 'Golden' });
    expect(p.color).toBe('Golden');
    expect(p.name).toBeUndefined();
    expect(p.allergies).toBeUndefined();
    expect(p.breed).toBeUndefined();
    expect(petUpdateSchema.parse({ breed: '' }).breed).toBeNull();
    expect(petUpdateSchema.parse({ breed: null }).breed).toBeNull();
  });
});

describe('contacts and weights', () => {
  it('treats empty optional contact fields as cleared', () => {
    const c = contactInputSchema.parse({
      kind: 'vet_clinic',
      name: 'Maple Street',
      phone: '',
      email: '',
    });
    expect(c.phone).toBeNull();
    expect(c.email).toBeNull();
  });
  it('validates website format', () => {
    expect(
      contactInputSchema.safeParse({ kind: 'other', name: 'X', website: 'example.com' }).success,
    ).toBe(false);
  });
  it('validates weights', () => {
    expect(
      weightInputSchema.safeParse({ measuredOn: '2026-01-01', weight: 0, unit: 'lb' }).success,
    ).toBe(false);
    expect(
      weightInputSchema.safeParse({ measuredOn: '2026-01-01', weight: 12.4, unit: 'kg' }).success,
    ).toBe(true);
  });
});

describe('age and weight helpers', () => {
  it('computes estimated birth month', () => {
    expect(estimatedBirthMonth({ years: 3, months: 2 }, '2026-11-12')).toBe('2023-09-01');
    expect(estimatedBirthMonth({ years: 0, months: 11 }, '2026-11-12')).toBe('2025-12-01');
  });
  it('formats ages', () => {
    const base = { estimatedBirthMonth: null, ageIsEstimated: false };
    expect(formatAge({ ...base, dateOfBirth: '2023-11-12' }, '2026-11-12')).toBe('3 years');
    expect(formatAge({ ...base, dateOfBirth: '2025-07-01' }, '2026-11-12')).toBe(
      '1 year, 4 months',
    );
    expect(formatAge({ ...base, dateOfBirth: '2026-10-20' }, '2026-11-12')).toBe('3 weeks');
    expect(
      formatAge(
        { dateOfBirth: null, estimatedBirthMonth: '2023-09-01', ageIsEstimated: true },
        '2026-11-12',
      ),
    ).toBe('About 3 years');
    expect(formatAge({ ...base, dateOfBirth: null }, '2026-11-12')).toBeNull();
  });
  it('converts weights', () => {
    expect(convertWeight(10, 'kg', 'lb')).toBe(22);
    expect(convertWeight(22.05, 'lb', 'kg')).toBe(10);
  });
  it('gets today in a time zone', () => {
    const now = new Date('2026-03-08T05:30:00Z');
    expect(todayIn('America/Los_Angeles', now)).toBe('2026-03-07');
    expect(todayIn('America/New_York', now)).toBe('2026-03-08');
  });
});
