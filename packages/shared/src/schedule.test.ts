import { describe, expect, it } from 'vitest';
import {
  appointmentUpdateSchema,
  calendarEventUpdateSchema,
  describeLead,
  describeRecurrence,
  dueStatus,
  expandDates,
  expandOccurrences,
  inQuietHours,
  localParts,
  medicationCreateSchema,
  parseRRule,
  preventiveUpdateSchema,
  quietHoursEnd,
  toRRule,
  vaccinationCreateSchema,
  vaccinationUpdateSchema,
  zonedTimeToUtc,
} from './index';

const NY = 'America/New_York';
const iso = (d: Date) => d.toISOString();

describe('local time → exact moment (daylight saving)', () => {
  it('keeps 8:00 AM at 8:00 AM across the March change', () => {
    expect(iso(zonedTimeToUtc('2026-03-07', '08:00', NY))).toBe('2026-03-07T13:00:00.000Z'); // EST
    expect(iso(zonedTimeToUtc('2026-03-08', '08:00', NY))).toBe('2026-03-08T12:00:00.000Z'); // EDT
    expect(iso(zonedTimeToUtc('2026-03-09', '08:00', NY))).toBe('2026-03-09T12:00:00.000Z');
  });
  it('moves a time that doesn’t exist (2:30 AM on March 8) forward to 3:30 AM', () => {
    const at = zonedTimeToUtc('2026-03-08', '02:30', NY);
    expect(iso(at)).toBe('2026-03-08T07:30:00.000Z');
    expect(localParts(at, NY).time).toBe('03:30');
  });
  it('uses the first 1:30 AM when it happens twice (November 1)', () => {
    const at = zonedTimeToUtc('2026-11-01', '01:30', NY);
    expect(iso(at)).toBe('2026-11-01T05:30:00.000Z'); // 1:30 EDT, not 1:30 EST (06:30Z)
  });
  it('keeps 8:00 AM at 8:00 AM across the November change', () => {
    expect(iso(zonedTimeToUtc('2026-10-31', '08:00', NY))).toBe('2026-10-31T12:00:00.000Z');
    expect(iso(zonedTimeToUtc('2026-11-01', '08:00', NY))).toBe('2026-11-01T13:00:00.000Z');
  });
  it('handles zones without daylight saving and other US zones', () => {
    expect(iso(zonedTimeToUtc('2026-07-01', '08:00', 'America/Phoenix'))).toBe(
      '2026-07-01T15:00:00.000Z',
    );
    expect(iso(zonedTimeToUtc('2026-01-15', '08:00', 'America/Los_Angeles'))).toBe(
      '2026-01-15T16:00:00.000Z',
    );
    expect(iso(zonedTimeToUtc('2026-07-15', '08:00', 'Pacific/Honolulu'))).toBe(
      '2026-07-15T18:00:00.000Z',
    );
  });
});

describe('repeating schedules', () => {
  it('twice-daily doses stay at local 8 AM / 8 PM through both changes', () => {
    for (const [from, to] of [
      ['2026-03-07T00:00:00Z', '2026-03-10T00:00:00Z'],
      ['2026-10-30T00:00:00Z', '2026-11-03T00:00:00Z'],
    ] as const) {
      const occ = expandOccurrences({
        startDate: '2026-01-01',
        times: ['20:00', '08:00'],
        timezone: NY,
        rule: { freq: 'daily', interval: 1 },
        from: new Date(from),
        to: new Date(to),
      });
      expect(occ.length).toBeGreaterThanOrEqual(6);
      for (const o of occ) expect(['08:00', '20:00']).toContain(localParts(o.at, NY).time);
      const times = occ.map((o) => o.at.getTime());
      expect(new Set(times).size).toBe(times.length); // no duplicates
      expect([...times].sort((a, b) => a - b)).toEqual(times); // in order
    }
  });
  it('every 2 weeks on Monday and Thursday', () => {
    const d = expandDates(
      '2026-11-02',
      { freq: 'weekly', interval: 2, byWeekday: [1, 4] },
      '2026-11-01',
      '2026-11-30',
    );
    expect(d).toEqual(['2026-11-02', '2026-11-05', '2026-11-16', '2026-11-19', '2026-11-30']);
  });
  it('monthly on the 31st uses the last day of shorter months; yearly Feb 29 → Feb 28', () => {
    expect(
      expandDates('2026-01-31', { freq: 'monthly', interval: 1 }, '2026-01-01', '2026-05-31'),
    ).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(
      expandDates('2028-02-29', { freq: 'yearly', interval: 1 }, '2028-01-01', '2030-12-31'),
    ).toEqual(['2028-02-29', '2029-02-28', '2030-02-28']);
  });
  it('respects “until”, “count” and a late window start', () => {
    expect(
      expandDates(
        '2026-11-01',
        { freq: 'daily', interval: 1, until: '2026-11-03' },
        '2026-10-01',
        '2026-12-31',
      ),
    ).toHaveLength(3);
    expect(
      expandDates(
        '2026-11-01',
        { freq: 'daily', interval: 3, count: 4 },
        '2026-11-05',
        '2026-12-31',
      ),
    ).toEqual(['2026-11-07', '2026-11-10']);
    // A schedule started years ago is still fast and correct.
    // 2,507 days after Jan 1, 2020 is Nov 12, 2026 (odd), so every-other-day lands on the 13th and 15th.
    expect(
      expandDates('2020-01-01', { freq: 'daily', interval: 2 }, '2026-11-12', '2026-11-16'),
    ).toEqual(['2026-11-13', '2026-11-15']);
  });
  it('one-off and excluded occurrences', () => {
    const one = expandOccurrences({
      startDate: '2026-11-20',
      times: ['09:00'],
      timezone: NY,
      rule: null,
      from: new Date('2026-11-01'),
      to: new Date('2026-12-01'),
    });
    expect(one.map((o) => iso(o.at))).toEqual(['2026-11-20T14:00:00.000Z']);
    const ex = expandOccurrences({
      startDate: '2026-11-20',
      times: ['09:00'],
      timezone: NY,
      rule: { freq: 'daily', interval: 1 },
      from: new Date('2026-11-20T00:00:00Z'),
      to: new Date('2026-11-23T00:00:00Z'),
      exclude: ['2026-11-21T14:00:00.000Z'],
    });
    expect(ex.map((o) => o.date)).toEqual(['2026-11-20', '2026-11-22']);
  });
  it('stores and describes repeat rules', () => {
    const r = { freq: 'weekly' as const, interval: 2, byWeekday: [4, 1], until: '2026-12-31' };
    expect(toRRule(r)).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;UNTIL=20261231');
    expect(parseRRule(toRRule(r))).toMatchObject({
      freq: 'weekly',
      interval: 2,
      byWeekday: [1, 4],
      until: '2026-12-31',
    });
    expect(describeRecurrence(parseRRule('FREQ=DAILY;INTERVAL=1'))).toBe('Every day');
    expect(describeRecurrence(parseRRule('FREQ=MONTHLY;INTERVAL=3'), '2026-11-14')).toBe(
      'Every 3 months on day 14',
    );
    expect(describeRecurrence(null)).toBe('Once');
    expect(parseRRule('FREQ=SECONDLY')).toBeNull();
  });
});

describe('quiet hours and reminders', () => {
  it('quiet hours can cross midnight', () => {
    expect(inQuietHours('23:30', '22:00', '07:00')).toBe(true);
    expect(inQuietHours('06:59', '22:00', '07:00')).toBe(true);
    expect(inQuietHours('07:00', '22:00', '07:00')).toBe(false);
    expect(inQuietHours('13:00', '12:00', '14:00')).toBe(true);
    expect(inQuietHours('13:00', null, null)).toBe(false);
    expect(iso(quietHoursEnd(new Date('2026-11-13T04:00:00Z'), NY, '07:00'))).toBe(
      '2026-11-13T12:00:00.000Z',
    );
  });
  it('describes lead times and due status', () => {
    expect(describeLead(0)).toBe('At the time');
    expect(describeLead(1440)).toBe('1 day before');
    expect(describeLead(120)).toBe('2 hours before');
    expect(dueStatus('2026-11-01', '2026-11-13')).toBe('overdue');
    expect(dueStatus('2026-11-20', '2026-11-13')).toBe('due_soon');
    expect(dueStatus('2027-03-01', '2026-11-13')).toBe('upcoming');
    expect(dueStatus(null, '2026-11-13')).toBe('none');
  });
});

describe('health input rules', () => {
  const pet = '7d3c1d7e-5d6e-4d6b-9c43-1b2a3c4d5e6f';
  it('medication doses must be written out (never calculated)', () => {
    const r = medicationCreateSchema.safeParse({
      petId: pet,
      name: 'Apoquel',
      dosageText: '',
      frequencyText: 'twice daily',
    });
    expect(r.success).toBe(false);
    expect(
      medicationCreateSchema.safeParse({
        petId: pet,
        name: 'Apoquel',
        dosageText: '1 tablet (16 mg)',
        frequencyText: 'twice daily',
        startDate: '2026-11-10',
        endDate: '2026-11-01',
      }).success,
    ).toBe(false);
  });
  it('vaccine next-due must come after the date given', () => {
    expect(
      vaccinationCreateSchema.safeParse({
        petId: pet,
        vaccineName: 'Rabies',
        administeredOn: '2026-03-14',
        nextDueOn: '2026-03-01',
      }).success,
    ).toBe(false);
    expect(
      vaccinationCreateSchema.parse({
        petId: pet,
        vaccineName: 'Rabies',
        administeredOn: '2026-03-14',
      }),
    ).toMatchObject({ remind: true, remindDaysBefore: 14 });
  });
  it('updates never fill in defaults you didn’t send', () => {
    expect(vaccinationUpdateSchema.parse({})).toEqual({});
    expect(preventiveUpdateSchema.parse({ title: 'Heartgard' })).toEqual({ title: 'Heartgard' });
    expect(appointmentUpdateSchema.parse({ status: 'completed' })).toEqual({ status: 'completed' });
    expect(calendarEventUpdateSchema.parse({ title: 'Walk' })).toEqual({
      title: 'Walk',
      scope: 'all',
    });
  });
});
