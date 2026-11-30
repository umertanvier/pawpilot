import { describe, expect, it } from 'vitest';
import {
  addMonths,
  claimChecklist,
  csvCell,
  expenseCreateSchema,
  forecastByMonth,
  formatMoney,
  monthlyAverage,
  monthsBetween,
  parseMoneyToCents,
  policyCreateSchema,
} from './money';

describe('money formatting and parsing', () => {
  it('formats cents as US dollars', () => {
    expect(formatMoney(123456)).toBe('$1,234.56');
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(98000, 'USD', { whole: true })).toBe('$980');
    expect(formatMoney(null)).toBe('—');
  });
  it('parses plain amounts only — no guessing', () => {
    expect(parseMoneyToCents('$1,234.56')).toBe(123456);
    expect(parseMoneyToCents('1234.5')).toBe(123450);
    expect(parseMoneyToCents(' 12 ')).toBe(1200);
    expect(parseMoneyToCents('USD 40')).toBe(4000);
    expect(parseMoneyToCents(19.99)).toBe(1999);
    expect(parseMoneyToCents('about 300')).toBeNull();
    expect(parseMoneyToCents('300-400')).toBeNull();
    expect(parseMoneyToCents('-5')).toBeNull();
    expect(parseMoneyToCents('1.234')).toBeNull();
    expect(parseMoneyToCents('99999999999')).toBeNull();
  });
  it('neutralizes spreadsheet formulas in CSV cells', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('Vet, "Lakeside"')).toBe('"Vet, ""Lakeside"""');
    expect(csvCell(null)).toBe('');
  });
});

describe('expense and policy validation', () => {
  const base = {
    petId: null,
    amountCents: 1000,
    spentOn: '2026-01-02',
    categoryId: '00000000-0000-4000-8000-000000000001',
  };
  it('a paid expense can’t be in the future; an estimate can', () => {
    expect(expenseCreateSchema.safeParse({ ...base, spentOn: '2099-01-01' }).success).toBe(false);
    expect(
      expenseCreateSchema.safeParse({ ...base, spentOn: '2099-01-01', kind: 'estimated' }).success,
    ).toBe(true);
    const ok = expenseCreateSchema.parse(base);
    expect(ok.kind).toBe('actual');
    expect(ok.currency).toBe('USD');
  });
  it('rejects negative amounts and odd currencies', () => {
    expect(expenseCreateSchema.safeParse({ ...base, amountCents: -1 }).success).toBe(false);
    expect(expenseCreateSchema.safeParse({ ...base, currency: 'usd' }).success).toBe(false);
  });
  it('a premium needs its interval, and renewal can’t precede the start', () => {
    const p = { petId: '00000000-0000-4000-8000-000000000002', insurerName: 'Acme' };
    expect(policyCreateSchema.safeParse({ ...p, premiumCents: 4500 }).success).toBe(false);
    expect(
      policyCreateSchema.safeParse({ ...p, premiumCents: 4500, premiumInterval: 'monthly' })
        .success,
    ).toBe(true);
    expect(
      policyCreateSchema.safeParse({ ...p, startDate: '2026-05-01', renewalDate: '2026-04-01' })
        .success,
    ).toBe(false);
  });
  it('the claim checklist asks for the insurer’s own form', () => {
    const c = claimChecklist([{ role: 'invoice' }]);
    expect(c.find((x) => x.key === 'invoice')?.done).toBe(true);
    expect(c.find((x) => x.key === 'medical_record')?.done).toBe(false);
    expect(c.some((x) => /insurer’s own claim form/.test(x.label))).toBe(true);
  });
});

describe('cost forecast math', () => {
  const months = monthsBetween('2026-01', '2026-12');
  it('month helpers', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(months).toHaveLength(12);
  });
  it('monthly, quarterly, yearly and once', () => {
    expect(
      forecastByMonth({ amountCents: 4500, frequency: 'monthly', startsOn: '2026-03-15' }, months),
    ).toEqual([0, 0, ...Array(10).fill(4500)]);
    const q = forecastByMonth(
      { amountCents: 9000, frequency: 'quarterly', startsOn: '2026-02-01' },
      months,
    );
    expect(q.filter(Boolean)).toHaveLength(4);
    expect(q[1]).toBe(9000);
    expect(q[4]).toBe(9000);
    expect(
      forecastByMonth(
        { amountCents: 30000, frequency: 'yearly', startsOn: '2025-06-10' },
        months,
      )[5],
    ).toBe(30000);
    expect(
      forecastByMonth(
        { amountCents: 80000, frequency: 'once', startsOn: '2026-07-01' },
        months,
      ).reduce((a, b) => a + b),
    ).toBe(80000);
  });
  it('weekly counts the real number of weeks in each month and respects the end date', () => {
    // Thursdays starting Jan 1 2026: January has 5 Thursdays, February 4.
    const w = forecastByMonth(
      { amountCents: 1000, frequency: 'weekly', startsOn: '2026-01-01', endsOn: '2026-02-28' },
      months,
    );
    expect(w[0]).toBe(5000);
    expect(w[1]).toBe(4000);
    expect(w[2]).toBe(0);
  });
  it('monthly averages', () => {
    expect(monthlyAverage({ amountCents: 1200, frequency: 'weekly' })).toBe(5200);
    expect(monthlyAverage({ amountCents: 36000, frequency: 'yearly' })).toBe(3000);
    expect(monthlyAverage({ amountCents: 500, frequency: 'once' })).toBe(0);
  });
});
