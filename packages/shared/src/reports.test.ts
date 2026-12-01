import { describe, expect, it } from 'vitest';
import {
  CHECKLIST_TEMPLATES,
  HELP_ARTICLES,
  LIFE_STAGES,
  interpretQuery,
  suggestLifeStage,
} from './reports';

const pets = [
  { id: 'p1', name: 'Biscuit', species: 'dog' },
  { id: 'p2', name: 'Mochi', species: 'cat' },
];
const today = '2026-11-30';

describe('understanding everyday search wording', () => {
  it('"Find the invoice from my last veterinary visit."', () => {
    const q = interpretQuery('Find the invoice from my last veterinary visit.', { pets, today })!;
    expect(q).toMatchObject({
      documentType: 'vet_invoice',
      types: ['document'],
      latestOnly: true,
      petIds: [],
    });
    expect(q.keywords).toBe('');
  });
  it('"Show all documents uploaded for my cat in September."', () => {
    const q = interpretQuery('Show all documents uploaded for my cat in September.', {
      pets,
      today,
    })!;
    expect(q).toMatchObject({
      types: ['document'],
      petIds: ['p2'],
      from: '2026-09-01',
      to: '2026-09-30',
      latestOnly: false,
    });
    expect(q.explanation).toEqual(
      expect.arrayContaining(['For your cat', 'Only documents', 'In September 2026']),
    );
  });
  it('uses last year for a month that hasn’t come yet this year', () => {
    const q = interpretQuery('vaccines in december', { pets, today: '2026-03-01' })!;
    expect(q).toMatchObject({ types: ['vaccination'], from: '2025-12-01', to: '2025-12-31' });
  });
  it('recognizes pet names and keeps the remaining keywords', () => {
    const q = interpretQuery("Biscuit's medications for itching", { pets, today })!;
    expect(q).toMatchObject({ petIds: ['p1'], types: ['medication'], keywords: 'itching' });
  });
  it('returns null for plain keywords', () => {
    expect(interpretQuery('apoquel', { pets, today })).toBeNull();
  });
});

describe('life-stage checklists', () => {
  it('has all six templates with unique keys and no schedules or doses', () => {
    for (const stage of LIFE_STAGES) {
      const items = CHECKLIST_TEMPLATES[stage];
      expect(items.length).toBeGreaterThanOrEqual(10);
      expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
      for (const i of items) {
        const t = `${i.title} ${i.description}`;
        expect(t, t).not.toMatch(/\b\d+\s*(mg|ml|weeks?|months?|years?|days?)\b/i);
        expect(t, t).not.toMatch(/\bevery \d|\bat \d+ (weeks|months)/i);
      }
    }
  });
  it('suggests a stage from species and age', () => {
    expect(suggestLifeStage('dog', 4)).toBe('puppy');
    expect(suggestLifeStage('cat', 40)).toBe('adult_cat');
    expect(suggestLifeStage('dog', 120)).toBe('senior_dog');
    expect(suggestLifeStage('cat', null)).toBe('adult_cat');
    expect(suggestLifeStage('rabbit', 10)).toBeNull();
  });
});

describe('help center', () => {
  it('has unique slugs and real content', () => {
    expect(new Set(HELP_ARTICLES.map((a) => a.slug)).size).toBe(HELP_ARTICLES.length);
    for (const a of HELP_ARTICLES) expect(a.sections.length).toBeGreaterThan(1);
  });
});
