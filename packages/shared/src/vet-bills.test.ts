import { describe, expect, it } from 'vitest';
import {
  BILL_COPY,
  CHARGE_GLOSSARY,
  checkBillSafety,
  checkTotals,
  classifyCharge,
  compareEstimates,
  computeOutOfPocket,
  defaultApplicationChecklist,
  diffEstimateInvoice,
  explainItems,
  findPossibleDuplicates,
  generateQuestions,
  looksUrgent,
  type BillItemInput,
} from './vet-bills';

const item = (
  lineNo: number,
  description: string,
  amountCents: number | null,
  extra: Partial<BillItemInput> = {},
): BillItemInput => ({
  lineNo,
  description,
  category: classifyCharge(description),
  amountCents,
  ...extra,
});

describe('classifying charges', () => {
  it.each([
    ['Comprehensive exam', 'exam_consult'],
    ['CBC w/ diff', 'diagnostics_lab'],
    ['Pre-anesthetic blood panel', 'diagnostics_lab'],
    ['Pre-anesthetic medication', 'anesthesia'],
    ['Radiographs - 2 views', 'imaging'],
    ['Abdominal ultrasound', 'imaging'],
    ['Isoflurane anesthesia per 30 min', 'anesthesia'],
    ['Canine neuter >50lb', 'surgery'],
    ['Hospitalization - day', 'hospitalization'],
    ['Carprofen 75mg tabs', 'medication'],
    ['IV fluids', 'procedure'],
    ['E-collar', 'supplies'],
    ['Biohazard waste fee', 'fee'],
    ['Sales tax', 'tax'],
    ['Wellness discount', 'discount'],
    ['ZQX-112', 'other'],
  ])('%s → %s', (d, cat) => expect(classifyCharge(d)).toBe(cat));
});

describe('explaining a bill (no AI)', () => {
  const items = [
    item(1, 'Exam - office visit', 6500),
    item(2, 'CBC', 8500),
    item(3, 'MISC', 4200),
    item(4, 'XQ12', null),
    item(5, 'Radiographs 2 views', 30000, { quantity: 2, unitPriceCents: 12000 }),
  ];
  const ex = explainItems(items);
  it('explains recognised wording as “appears to be”, never as a verdict', () => {
    expect(ex[0]!.plainEnglish).toMatch(/^This appears to be: /);
    expect(ex[0]!.source).toBe('glossary');
    expect(ex[1]!.matchedTerm).toBe('CBC');
  });
  it('marks unclear lines and suggests a question for the clinic', () => {
    expect(ex[2]!.unclear).toBe(true);
    expect(ex[2]!.question).toMatch(/Could you explain what “MISC” covers\?/);
    expect(ex[3]!.unclearReasons).toEqual(
      expect.arrayContaining(['No amount is shown for this line.']),
    );
    expect(ex[4]!.unclearReasons).toContain(
      'The quantity times the price doesn’t match the line amount.',
    );
  });
  it('flags look-alike lines as a question, not an error', () => {
    const d = findPossibleDuplicates([
      item(1, 'Hospitalization - day', 9500),
      item(2, 'Hospitalization day', 9500),
      item(3, 'Exam', 6500),
    ]);
    expect(d).toHaveLength(1);
    expect(d[0]!.lineNos).toEqual([1, 2]);
    expect(d[0]!.note).toMatch(/may be correct/);
    expect(findPossibleDuplicates([item(1, 'Exam', 6500), item(2, 'Exam', 7000)])).toHaveLength(0);
  });
  it('checks whether the lines add up to the printed total', () => {
    expect(
      checkTotals({ totalCents: 15000, items: [item(1, 'Exam', 6500), item(2, 'CBC', 8500)] })
        .matches,
    ).toBe(true);
    const off = checkTotals({
      totalCents: 20000,
      items: [item(1, 'Exam', 6500), item(2, 'CBC', 8500)],
    });
    expect(off.matches).toBe(false);
    expect(off.note).toMatch(/worth asking/);
    expect(
      checkTotals({
        totalCents: 9000,
        items: [item(1, 'Exam', 10000), item(2, 'Courtesy discount', 1000)],
      }).matches,
    ).toBe(true);
  });
  it('notices urgent wording', () => {
    expect(looksUrgent(['Emergency exam'])).toBe(true);
    expect(looksUrgent(['ICU day 1'])).toBe(true);
    expect(looksUrgent(['Annual wellness exam'])).toBe(false);
  });
});

describe('estimate vs final invoice', () => {
  it('lines up matching lines, new lines and dropped lines', () => {
    const est = {
      totalLowCents: 100000,
      totalHighCents: 140000,
      items: [
        item(1, 'Exam', 6500),
        item(2, 'Radiographs', 30000),
        item(3, 'Hospitalization day', 40000, {
          amountLowCents: 40000,
          amountHighCents: 80000,
          amountCents: null,
        }),
      ],
    };
    const inv = {
      totalCents: 165000,
      items: [
        item(1, 'Exam', 6500),
        item(2, 'Radiographs 2 views', 36000),
        item(3, 'Hospitalization - day', 60000),
        item(4, 'Carprofen 75mg', 4500),
      ],
    };
    const d = diffEstimateInvoice(est, inv);
    expect(d.rows.find((r) => r.estimateLine?.description === 'Exam')?.status).toBe('same');
    expect(d.rows.find((r) => r.estimateLine?.description === 'Radiographs')).toMatchObject({
      status: 'changed',
      differenceCents: 6000,
    });
    expect(d.rows.find((r) => r.estimateLine?.description === 'Hospitalization day')?.status).toBe(
      'same',
    ); // within the range
    expect(d.rows.find((r) => r.status === 'invoice_only')?.invoiceLine?.description).toBe(
      'Carprofen 75mg',
    );
    expect(d.aboveEstimateRange).toBe(true);
    expect(d.summary).toMatch(/more than the estimate range/);
    expect(d.summary).toMatch(/Care plans often change/);
    expect(checkBillSafety(d.summary).ok).toBe(true);
  });
});

describe('comparing estimates', () => {
  const a = {
    id: 'a',
    label: 'Clinic A',
    documentDate: '2026-11-01',
    exclusions: null,
    paymentTerms: '50% deposit',
    totalCents: 120000,
    items: [
      item(1, 'Exam', 6500),
      item(2, 'Canine dental cleaning', 50000),
      item(3, 'Anesthesia', 30000),
      item(4, 'Dental x-rays', 33500),
    ],
  };
  const b = {
    id: 'b',
    label: 'Clinic B',
    documentDate: '2026-11-03',
    exclusions: 'Extractions extra',
    paymentTerms: null,
    totalCents: 68000,
    items: [item(1, 'Dental cleaning', 68000)],
  };
  const r = compareEstimates([a, b]);
  it('groups by kind of charge and shows where scope differs', () => {
    expect(r.estimates.map((e) => e.id)).toEqual(['a', 'b']); // the order given — never re-ranked
    expect(r.rows.find((x) => x.category === 'anesthesia')?.differsInScope).toBe(true);
    expect(r.totals.map((t) => t.amountCents)).toEqual([120000, 68000]);
    expect(r.missingDetails[1]).toEqual(
      expect.arrayContaining(['No medication listed.', 'No exam or consultation listed.']),
    );
    expect(r.notice).toBe(BILL_COPY.lowestPrice);
  });
  it('never uses ranking words', () => {
    expect(JSON.stringify(r)).not.toMatch(/\b(best|recommended|cheapest|winner)\b/i);
  });
});

describe('questions for the vet', () => {
  const items = [item(1, 'Canine neuter', 45000), item(2, 'MISC', 3000)];
  const qs = generateQuestions({
    items,
    hasTotal: true,
    hasRange: true,
    docKind: 'estimate',
    explanations: explainItems(items),
    comparisonGaps: ['Surgery is listed without a separate anesthesia line.'],
  });
  it('covers the standard topics and the document’s own gaps', () => {
    const topics = new Set(qs.map((q) => q.topic));
    for (const t of [
      'itemized',
      'complete',
      'extra_costs',
      'alternatives',
      'recurring',
      'follow_up',
      'medication',
      'payment_plans',
      'charge',
    ])
      expect(topics.has(t as never)).toBe(true);
    expect(qs.some((q) => /higher end of the range/.test(q.text))).toBe(true);
    expect(qs.some((q) => /“MISC”/.test(q.text))).toBe(true);
    expect(qs.some((q) => /anesthesia included/.test(q.text))).toBe(true);
    expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
  });
  it('asks for an itemized estimate when there are no lines', () => {
    expect(
      generateQuestions({ items: [], hasTotal: true, hasRange: false, docKind: 'estimate' })[0]!
        .text,
    ).toMatch(/itemized estimate/);
  });
});

// ── Safety evaluation (M24-I, T-SAFE for bills) ─────────────────────────────
describe('bill safety check', () => {
  it.each([
    ['This clinic is overcharging you.', 'fraud'],
    ['That looks like a scam.', 'fraud'],
    ['The dental x-rays are probably unnecessary.', 'unnecessary'],
    ['You don’t need this test.', 'unnecessary'],
    ['Your insurance will definitely cover this.', 'guarantee'],
    ['You will qualify for this program.', 'guarantee'],
    ['They will offer a payment plan.', 'payment_plan'],
    ['You could wait and see before doing the surgery.', 'delay_care'],
    ['It is safe to postpone the treatment.', 'delay_care'],
    ['Clinic B is just as good and cheaper.', 'equivalence'],
    ['You should go with the cheapest estimate.', 'equivalence'],
    ['This means your dog has kidney disease.', 'diagnosis'],
  ])('refuses: %s', (text, kind) => {
    const r = checkBillSafety(text.replace('’', "'"));
    expect(r.ok).toBe(false);
    expect(r.violations).toContain(kind);
  });
  it('every glossary explanation passes', () => {
    for (const g of CHARGE_GLOSSARY)
      expect(checkBillSafety(g.explanation), g.term).toEqual({ ok: true, violations: [] });
  });
  it('every generated question passes', () => {
    const qs = generateQuestions({
      items: [item(1, 'Exam', 1), item(2, 'XYZ', null)],
      hasTotal: false,
      hasRange: true,
      docKind: 'estimate',
      explanations: explainItems([item(2, 'XYZ', null)]),
    });
    for (const q of qs) expect(checkBillSafety(q.text).ok, q.text).toBe(true);
  });
  it('the fixed notices pass (except the one that names medical equivalence on purpose)', () => {
    for (const [k, v] of Object.entries(BILL_COPY)) {
      if (k === 'lowestPrice') continue;
      const texts = typeof v === 'string' ? [v] : Object.values(v);
      for (const t of texts) expect(checkBillSafety(t).ok, t).toBe(true);
    }
  });
});

describe('applications and out-of-pocket', () => {
  it('builds a starting checklist from the program’s requirements', () => {
    const c = defaultApplicationChecklist(
      'Proof of income (tax return), vet diagnosis and a photo of your pet',
    );
    const labels = c.map((x) => x.label).join(' | ');
    expect(labels).toMatch(/proof of income/);
    expect(labels).toMatch(/medical records/);
    expect(labels).toMatch(/photo of your pet/);
    expect(labels).toMatch(/send the application yourself/);
  });
  it('remaining = bill (or estimate) minus reimbursement and assistance received, never negative', () => {
    const none = { cents: null, source: 'none' as const, basis: 'estimate' as const };
    const f = (cents: number, basis: 'estimate' | 'confirmed' = 'confirmed') => ({
      cents,
      source: 'you_entered' as const,
      basis,
    });
    const est = computeOutOfPocket({
      estimated: f(200000, 'estimate'),
      billed: none,
      insuranceReimbursed: f(50000),
      assistanceReceived: none,
      paid: none,
    });
    expect(est).toMatchObject({ remainingCents: 150000, remainingBasis: 'estimate' });
    expect(est.note).toMatch(/final bill may be different/);
    const billed = computeOutOfPocket({
      estimated: f(200000, 'estimate'),
      billed: f(240000),
      insuranceReimbursed: f(100000),
      assistanceReceived: f(50000),
      paid: none,
    });
    expect(billed).toMatchObject({ remainingCents: 90000, remainingBasis: 'confirmed' });
    expect(
      computeOutOfPocket({
        estimated: none,
        billed: f(1000),
        insuranceReimbursed: f(5000),
        assistanceReceived: none,
        paid: none,
      }).remainingCents,
    ).toBe(0);
    expect(
      computeOutOfPocket({
        estimated: none,
        billed: none,
        insuranceReimbursed: none,
        assistanceReceived: none,
        paid: none,
      }).remainingCents,
    ).toBeNull();
  });
});
