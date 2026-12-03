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
/** Later migrations may change a proposed price; the newest one wins. */
const allSql = readdirSync(migrationsDir)
  .sort()
  .map((f) => readFileSync(join(migrationsDir, f), 'utf8'))
  .join('\n');
function latestPrice(code: string, seeded: number) {
  const re = new RegExp(`set proposed_monthly_price_cents = (\\d+) where code = '${code}'`, 'g');
  let price = seeded;
  for (const m of allSql.matchAll(re)) price = Number(m[1]);
  return price;
}

describe('plan_definitions seed', () => {
  for (const code of PLAN_CODES) {
    it(`${code} matches packages/shared/src/plans.ts`, () => {
      const re = new RegExp(`\\('${code}', '([^']+)', (\\d+),\\s*'([^']+)',\\s*'([^']+)'\\)`);
      const m = re.exec(sql);
      expect(m, `seed row for ${code}`).not.toBeNull();
      const [, name, price, limits, features] = m!;
      expect(name).toBe(PLANS[code].name);
      expect(latestPrice(code, Number(price))).toBe(PLANS[code].proposedMonthlyPriceCents);
      expect(JSON.parse(limits!)).toEqual(PLANS[code].limits);
      expect(JSON.parse(features!)).toEqual(PLANS[code].features);
    });
  }
});
