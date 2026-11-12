/**
 * Guards "no hard-coded limits drift": the plan seed in the database migration must match
 * the central plan config in plans.ts exactly.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLANS, PLAN_CODES } from './plans';

const migrationsDir = join(__dirname, '../../../supabase/migrations');
const file = readdirSync(migrationsDir).find((f) => f.includes('plans_and_subscriptions'));
const sql = readFileSync(join(migrationsDir, file!), 'utf8');

describe('plan_definitions seed', () => {
  for (const code of PLAN_CODES) {
    it(`${code} matches packages/shared/src/plans.ts`, () => {
      const re = new RegExp(`\\('${code}', '([^']+)', (\\d+),\\s*'([^']+)',\\s*'([^']+)'\\)`);
      const m = re.exec(sql);
      expect(m, `seed row for ${code}`).not.toBeNull();
      const [, name, price, limits, features] = m!;
      expect(name).toBe(PLANS[code].name);
      expect(Number(price)).toBe(PLANS[code].proposedMonthlyPriceCents);
      expect(JSON.parse(limits!)).toEqual(PLANS[code].limits);
      expect(JSON.parse(features!)).toEqual(PLANS[code].features);
    });
  }
});
