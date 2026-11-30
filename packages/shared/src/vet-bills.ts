import { z } from 'zod';
import { formatMoney } from './money';
import { isoDate } from './pets';

/**
 * Vet Bill Rescue (M24): estimates and bills, plain-English explanations, comparisons, neutral
 * questions for the vet, the assistance directory and applications, out-of-pocket planning.
 *
 * Everything here is paperwork and money support. Nothing diagnoses, judges a treatment, or
 * promises help. The explanations below work without any AI; when AI is used it only fills gaps,
 * and its words pass through `checkBillSafety` first.
 */

// ── Copy that must appear (M24-C11, M24-E20, M24-I09) ───────────────────────
export const BILL_COPY = {
  disclaimer:
    'PawPilot explains paperwork and money. It can’t judge whether a treatment is right for your pet — only your veterinarian can.',
  lowestPrice:
    'The lowest price is not necessarily medically equivalent. Estimates can include different care.',
  assistanceChanges:
    'Funding, eligibility and availability change often — confirm the details with the organization before you rely on them.',
  urgent:
    'If your pet needs urgent care, don’t wait to compare costs. Contact your veterinarian or an emergency animal hospital immediately.',
  explanationSource: {
    glossary: 'Explained from PawPilot’s glossary of common vet charges.',
    ai: 'Explained with AI from the wording on the document, then checked by PawPilot. It can be wrong — ask your clinic if anything is unclear.',
  },
  neverSubmits:
    'PawPilot never sends an application or shares your documents. You choose what to send, and send it yourself.',
} as const;

// ── Line items ──────────────────────────────────────────────────────────────
export const ITEM_CATEGORIES = [
  'exam_consult',
  'diagnostics_lab',
  'imaging',
  'procedure',
  'surgery',
  'anesthesia',
  'hospitalization',
  'medication',
  'supplies',
  'fee',
  'tax',
  'discount',
  'other',
] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export const ITEM_CATEGORY_LABEL: Record<ItemCategory, string> = {
  exam_consult: 'Exam and consultation',
  diagnostics_lab: 'Lab tests',
  imaging: 'Imaging (X-rays, ultrasound)',
  procedure: 'Procedures and treatments',
  surgery: 'Surgery',
  anesthesia: 'Anesthesia and monitoring',
  hospitalization: 'Hospital stay and nursing',
  medication: 'Medications',
  supplies: 'Supplies',
  fee: 'Additional fees',
  tax: 'Taxes',
  discount: 'Discounts',
  other: 'Other',
};

export const DOC_KINDS = [
  'estimate',
  'itemized_bill',
  'final_invoice',
  'treatment_breakdown',
] as const;
export type BillDocKind = (typeof DOC_KINDS)[number];
export const DOC_KIND_LABEL: Record<BillDocKind, string> = {
  estimate: 'Estimate',
  itemized_bill: 'Itemized bill',
  final_invoice: 'Final invoice',
  treatment_breakdown: 'Treatment cost breakdown',
};

const RULES: [ItemCategory, RegExp][] = [
  ['discount', /\b(discount|disc\.?|courtesy|coupon|credit|wellness plan adj|adjustment|-\s*\$)/i],
  ['tax', /\b(sales )?tax\b|\bvat\b|\bgst\b/i],
  // Blood tests named after anesthesia are lab work, so they're checked before the anesthesia rule.
  ['diagnostics_lab', /\bpre-?(an(a)?esthetic|surgical|op)\s+(blood|panel|lab|screen|profile)/i],
  [
    'anesthesia',
    /\b(an(a)?esthe|sedat|propofol|isoflurane|sevoflurane|intubat|pre-?med|induction)/i,
  ],
  [
    'surgery',
    /\b(surg|spay|neuter|castrat|ovariohysterect|ohe\b|enucleat|amputat|laparotom|cystotom|tplo|ccl|extraction|excision|mass removal|lumpectomy)/i,
  ],
  [
    'imaging',
    /\b(x-?ray|radiograph|rad(s)?\b|ultrasound|\bus\b|echo(cardiogram)?|ct scan|\bct\b|mri|fluoroscop|imaging)/i,
  ],
  [
    'diagnostics_lab',
    /\b(cbc|chem(istry)?|panel|blood work|bloodwork|urinalysis|\bua\b|fecal|culture|cytolog|histopath|biopsy|lab\b|laborator|heartworm test|snap|t4|thyroid|pcr|titer|glucose|lytes|electrolyte|sdma|pre-?anesthetic (blood|panel))/i,
  ],
  [
    'hospitalization',
    /\b(hospital|boarding|kennel|icu|intensive care|overnight|observation|nursing care|monitoring|daily care|cage)/i,
  ],
  [
    'exam_consult',
    /\b(exam(ination)?|consult|office visit|recheck|re-?check|evaluation|assessment|doctor'?s? fee|emergency fee|after.?hours exam|triage)/i,
  ],
  [
    'medication',
    /\b(tab(let)?s?\b|cap(sule)?s?\b|mg\b|ml\b|inj(ection)?\b|injectable|rx\b|medication|antibiotic|carprofen|rimadyl|meloxicam|metacam|gabapentin|apoquel|cytopoint|cefovecin|convenia|amoxi|clavamox|cerenia|maropitant|buprenorphine|tramadol|prednis|dexameth|ointment|drops|suspension|vaccin|bravecto|nexgard|simparica|heartgard|revolution|frontline)/i,
  ],
  [
    'procedure',
    /\b(iv fluid|fluids|catheter|wound|lacerat|bandag|splint|suture|dental cleaning|dental prophy|prophylaxis|cleaning|euthanas|cremat|microchip|nail trim|anal gland|ear flush|cystocentesis|aspirat|therapy|treatment|procedure|oxygen|transfusion|cpr)/i,
  ],
  ['supplies', /\b(supplies|e-?collar|cone|syringe|gauze|kit|disposable|pack|bowl|food|diet)/i],
  [
    'fee',
    /\b(fee|charge|surcharge|biohazard|medical waste|disposal|admin|processing|service charge|records|after.?hours|emergency surcharge|deposit)/i,
  ],
];

/** A best guess at what kind of charge a line is, from its wording. The owner can change it. */
export function classifyCharge(description: string): ItemCategory {
  const d = description.trim();
  for (const [cat, re] of RULES) if (re.test(d)) return cat;
  return 'other';
}

// ── Glossary of common charges (no AI) ──────────────────────────────────────
// Each entry says what the wording usually refers to — never whether it's needed or fairly priced.
interface GlossaryEntry {
  term: string;
  pattern: RegExp;
  explanation: string;
}
export const CHARGE_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Exam',
    pattern: /\b(exam(ination)?|office visit|physical exam)\b/i,
    explanation: 'The veterinarian’s hands-on check of your pet during the visit.',
  },
  {
    term: 'Recheck',
    pattern: /\b(re-?check|follow.?up (exam|visit))\b/i,
    explanation: 'A follow-up visit to see how things are going after earlier care.',
  },
  {
    term: 'Consultation',
    pattern: /\bconsult(ation)?\b/i,
    explanation:
      'Time with a veterinarian (sometimes a specialist) to discuss your pet’s situation and options.',
  },
  {
    term: 'Emergency exam',
    pattern: /\b(emergency|er|after.?hours|urgent) (exam|visit|fee|consult)/i,
    explanation:
      'The exam charge at an emergency or after-hours service, which is usually priced differently from a regular visit.',
  },
  {
    term: 'Triage',
    pattern: /\btriage\b/i,
    explanation: 'A first quick check on arrival to decide how urgently your pet needs to be seen.',
  },
  {
    term: 'CBC',
    pattern: /\b(cbc|complete blood count)\b/i,
    explanation:
      'A complete blood count — a common blood test that counts red cells, white cells and platelets.',
  },
  {
    term: 'Chemistry panel',
    pattern: /\b(chem(istry)?( panel| profile)?|blood chemistry|biochem)\b/i,
    explanation:
      'A blood test that looks at substances related to organ function, such as the liver and kidneys.',
  },
  {
    term: 'Pre-anesthetic blood work',
    pattern: /\bpre-?(anesthetic|anaesthetic|surgical|op) (blood|panel|lab|screen)/i,
    explanation: 'Blood tests done before anesthesia, commonly used to help plan it.',
  },
  {
    term: 'Electrolytes',
    pattern: /\b(electrolytes?|lytes)\b/i,
    explanation: 'A blood test measuring salts such as sodium and potassium.',
  },
  {
    term: 'Urinalysis',
    pattern: /\b(urinalysis|\bua\b|urine (test|analysis))\b/i,
    explanation: 'A test of a urine sample.',
  },
  {
    term: 'Urine culture',
    pattern: /\burine culture\b/i,
    explanation:
      'A lab test that checks a urine sample for bacteria and which medications they respond to.',
  },
  {
    term: 'Cystocentesis',
    pattern: /\bcystocentesis\b/i,
    explanation:
      'Collecting a urine sample directly from the bladder with a fine needle, so the sample is clean.',
  },
  {
    term: 'Fecal test',
    pattern: /\b(fecal|stool) (test|exam|float|analysis|panel)?/i,
    explanation: 'A test of a stool sample, often to look for intestinal parasites.',
  },
  {
    term: 'Heartworm test',
    pattern: /\bheartworm (test|antigen|snap)\b/i,
    explanation: 'A blood test that checks for heartworm infection.',
  },
  {
    term: 'Thyroid test',
    pattern: /\b(t4|thyroid)\b/i,
    explanation: 'A blood test that measures thyroid hormone.',
  },
  {
    term: 'Cytology',
    pattern: /\bcytolog/i,
    explanation:
      'Looking at cells from a sample (for example from a lump, the ear or the skin) under a microscope.',
  },
  {
    term: 'Fine needle aspirate',
    pattern: /\b(fine.?needle aspirat|fna|aspirate)\b/i,
    explanation:
      'Collecting a small sample of cells with a thin needle, often from a lump, for testing.',
  },
  {
    term: 'Biopsy / histopathology',
    pattern: /\b(biopsy|histopath)/i,
    explanation: 'Sending a tissue sample to a lab for a pathologist to examine.',
  },
  {
    term: 'X-rays',
    pattern: /\b(x-?rays?|radiographs?|rads)\b/i,
    explanation:
      'Radiographs — images of bones and organs. Estimates often price them per view or per set of views.',
  },
  {
    term: 'Ultrasound',
    pattern: /\b(ultrasound|sonogram|abdominal us)\b/i,
    explanation: 'An imaging test that uses sound waves to look at organs.',
  },
  {
    term: 'Echocardiogram',
    pattern: /\becho(cardiogram)?\b/i,
    explanation: 'An ultrasound of the heart.',
  },
  {
    term: 'CT / MRI',
    pattern: /\b(ct scan|\bct\b|mri)\b/i,
    explanation:
      'Advanced imaging, usually done under anesthesia at a specialty or teaching hospital.',
  },
  {
    term: 'Anesthesia',
    pattern: /\ban(a)?esthe(sia|tic)\b(?! (blood|panel|screen))/i,
    explanation:
      'Medication and equipment that keep your pet unconscious and pain-free during a procedure. Often priced by time.',
  },
  {
    term: 'Anesthesia monitoring',
    pattern: /\b(an(a)?esthe\w* monitor|monitoring)\b/i,
    explanation:
      'A technician or equipment watching heart rate, breathing, oxygen and blood pressure during anesthesia or a hospital stay.',
  },
  {
    term: 'Sedation',
    pattern: /\bsedat/i,
    explanation: 'Medication that makes your pet calm or sleepy without full anesthesia.',
  },
  {
    term: 'Pre-medication',
    pattern: /\bpre-?med(ication)?s?\b/i,
    explanation: 'Medications given before anesthesia, often to calm and to manage pain.',
  },
  {
    term: 'Induction',
    pattern: /\binduction\b/i,
    explanation: 'The medication used to start anesthesia.',
  },
  {
    term: 'Intubation',
    pattern: /\bintubat/i,
    explanation: 'Placing a breathing tube during anesthesia.',
  },
  {
    term: 'IV catheter',
    pattern: /\b(iv )?catheter\b/i,
    explanation: 'A small tube placed in a vein so fluids and medications can be given.',
  },
  {
    term: 'IV fluids',
    pattern: /\b(iv |intravenous |sub-?q |subcutaneous )?fluids?( therapy)?\b/i,
    explanation:
      'Fluids given into a vein (IV) or under the skin (SubQ), often to support hydration.',
  },
  {
    term: 'Hospitalization',
    pattern: /\b(hospitali[sz]ation|hospital stay|in-?patient|daily care|kennel)\b/i,
    explanation: 'Your pet staying at the hospital. Often charged per day or per night.',
  },
  {
    term: 'ICU',
    pattern: /\b(icu|intensive care|critical care)\b/i,
    explanation: 'Hospital care with closer monitoring than a regular ward.',
  },
  {
    term: 'Oxygen',
    pattern: /\boxygen\b/i,
    explanation: 'Oxygen given in a cage or by tube, usually charged by time.',
  },
  {
    term: 'Dental cleaning',
    pattern: /\b(dental (cleaning|prophy\w*)|prophy(laxis)?|cohat|scale and polish)\b/i,
    explanation: 'Cleaning the teeth under anesthesia, usually with scaling and polishing.',
  },
  {
    term: 'Dental X-rays',
    pattern: /\bdental (x-?rays?|radiographs?)\b/i,
    explanation: 'X-rays of the teeth and jaw, often taken during a dental procedure.',
  },
  {
    term: 'Extraction',
    pattern: /\bextraction/i,
    explanation:
      'Removing a tooth. Estimates often price extractions per tooth and by how complex they are.',
  },
  {
    term: 'Spay',
    pattern: /\b(spay|ovariohysterectomy|ohe)\b/i,
    explanation: 'Surgery to remove a female pet’s reproductive organs.',
  },
  {
    term: 'Neuter',
    pattern: /\b(neuter|castration)\b/i,
    explanation: 'Surgery to remove a male pet’s testicles.',
  },
  {
    term: 'Mass removal',
    pattern: /\b(mass removal|lumpectomy|excision)\b/i,
    explanation: 'Surgery to remove a lump or growth.',
  },
  {
    term: 'Surgery',
    pattern: /\bsurg(ery|ical)\b/i,
    explanation:
      'An operation. The line usually covers the surgeon’s time; anesthesia, supplies and hospital stay are often listed separately.',
  },
  {
    term: 'Surgical pack',
    pattern: /\b(surgical|surgery) (pack|kit|supplies)\b/i,
    explanation: 'Sterile instruments and supplies used during surgery.',
  },
  { term: 'Sutures', pattern: /\bsutur/i, explanation: 'Stitches.' },
  {
    term: 'Bandage',
    pattern: /\b(bandage|bandaging|wrap)\b/i,
    explanation: 'Dressing a wound or limb.',
  },
  {
    term: 'Wound care',
    pattern: /\b(wound|laceration) (care|repair|treatment)\b/i,
    explanation: 'Cleaning and treating a wound or cut.',
  },
  {
    term: 'E-collar',
    pattern: /\b(e-?collar|elizabethan collar|cone)\b/i,
    explanation:
      'A protective collar (the “cone”) that keeps your pet from licking or scratching a wound.',
  },
  {
    term: 'Pain medication',
    pattern:
      /\b(analgesi|pain (med|relief|management)|carprofen|rimadyl|meloxicam|metacam|buprenorphine|gabapentin|tramadol)/i,
    explanation: 'Medication for pain or inflammation.',
  },
  {
    term: 'Antibiotic',
    pattern:
      /\b(antibiotic|amoxi|clavamox|cefovecin|convenia|cephalexin|doxycycline|metronidazole|enrofloxacin|baytril)/i,
    explanation: 'Medication used against bacterial infections.',
  },
  {
    term: 'Anti-nausea medication',
    pattern: /\b(cerenia|maropitant|ondansetron|anti-?(nausea|emetic))/i,
    explanation: 'Medication used for nausea or vomiting.',
  },
  {
    term: 'Injection',
    pattern: /\b(inj(ection)?|injectable)\b/i,
    explanation: 'A medication given by injection at the clinic.',
  },
  {
    term: 'Medication to go home',
    pattern: /\b(dispens|to go home|take.?home|rx)\b/i,
    explanation: 'Medication for you to give at home.',
  },
  {
    term: 'Vaccine',
    pattern: /\b(vaccin|rabies|dhpp|da2pp|fvrcp|bordetella|leptospirosis|lepto|felv)\b/i,
    explanation: 'A vaccination.',
  },
  {
    term: 'Parasite prevention',
    pattern:
      /\b(bravecto|nexgard|simparica|heartgard|revolution|frontline|credelio|interceptor|sentinel|flea|tick|heartworm prevent)/i,
    explanation: 'Medication to prevent fleas, ticks, heartworm or other parasites.',
  },
  {
    term: 'Microchip',
    pattern: /\bmicrochip\b/i,
    explanation: 'Implanting an ID microchip (sometimes including registration).',
  },
  {
    term: 'Euthanasia',
    pattern: /\beuthanas/i,
    explanation: 'A peaceful, humane end-of-life procedure.',
  },
  {
    term: 'Cremation',
    pattern: /\bcremat/i,
    explanation:
      'Cremation after death. “Private” or “individual” usually means ashes are returned; “communal” usually means they are not.',
  },
  {
    term: 'Biohazard / medical waste fee',
    pattern: /\b(biohazard|medical waste|hazardous waste|sharps disposal)\b/i,
    explanation: 'A charge for safely disposing of medical waste.',
  },
  {
    term: 'After-hours or emergency fee',
    pattern: /\b(after.?hours|emergency surcharge|holiday|weekend|night) (fee|charge|surcharge)?/i,
    explanation: 'An added charge for care outside regular hours.',
  },
  {
    term: 'Deposit',
    pattern: /\bdeposit\b/i,
    explanation: 'Money paid up front, usually taken off the final bill.',
  },
  {
    term: 'Records fee',
    pattern: /\brecords? (fee|request|transfer)\b/i,
    explanation: 'A charge for copying or sending medical records.',
  },
  {
    term: 'Discount',
    pattern: /\b(discount|courtesy|coupon|credit)\b/i,
    explanation: 'An amount taken off the bill.',
  },
  {
    term: 'Tax',
    pattern: /\b(sales )?tax\b/i,
    explanation: 'Sales tax on taxable items or services.',
  },
];

export function lookupCharge(description: string): GlossaryEntry | null {
  return CHARGE_GLOSSARY.find((g) => g.pattern.test(description)) ?? null;
}

// ── Safety check for any explanation text (M24-B07, B08, I01–I07) ───────────
const UNSAFE: { kind: string; re: RegExp }[] = [
  {
    kind: 'fraud',
    re: /\b(fraud\w*|scam\w*|rip-?off|ripped off|ripping (you )?off|swindl\w*|cheat\w*|dishonest|over-?charg\w*|price gouging|gouging|padding the bill|padded)\b/i,
  },
  {
    kind: 'unnecessary',
    re: /\b(unnecessar\w*|not (really )?(needed|necessary|required)|(don'?t|doesn'?t|do not|does not|won'?t) (really )?need (this|it|that)|waste of money|could skip|can skip|safe to skip|optional and can be|over-?treat\w*|upsell\w*)\b/i,
  },
  {
    kind: 'guarantee',
    re: /\b(guarantee\w*|will (definitely |certainly |surely )?(be )?(covered|reimbursed|approved|paid)|will (definitely |certainly |surely )?(cover|reimburse|pay for|approve)\b|is (definitely |certainly )?covered|you (will|'?ll) (qualify|get (the )?(money|funding|help|reimbursed))|definitely qualif\w*|assured|promis\w*)\b/i,
  },
  {
    kind: 'payment_plan',
    re: /\b(will (offer|give you|accept) (a )?payment plan|(they|the clinic) (will|must) (let you pay|offer financing))\b/i,
  },
  {
    kind: 'delay_care',
    re: /\b(delay\w* (the )?(treatment|care|surgery|procedure|visit)|wait (until|and see|a few days|to see)|postpon\w* (the )?(treatment|care|surgery|procedure)|no rush|isn'?t urgent|not urgent)\b/i,
  },
  {
    kind: 'equivalence',
    re: /\b(medically equivalent|same (care|treatment|quality)|just as good|identical care|cheaper (one )?is (just as|as) good|best (estimate|option|choice|value|deal)|should (go with|choose|pick) (the )?(cheaper|cheapest|lowest))\b/i,
  },
  {
    kind: 'diagnosis',
    re: /\b(diagnos\w*|your (pet|dog|cat) (has|probably has|likely has|is suffering)|this (means|indicates|suggests) (your|that your) (pet|dog|cat)|prognosis)\b/i,
  },
];

export interface SafetyResult {
  ok: boolean;
  violations: string[];
}
/** Refuses wording PawPilot must never use about a bill, a clinic, coverage or assistance. */
export function checkBillSafety(text: string): SafetyResult {
  const violations = UNSAFE.filter((u) => u.re.test(text)).map((u) => u.kind);
  return { ok: violations.length === 0, violations: [...new Set(violations)] };
}

/** Wording on a bill that suggests the situation may be urgent (shows the urgent-care notice). */
export function looksUrgent(texts: string[]): boolean {
  return texts.some((t) =>
    /\b(emergenc\w*|er\b|icu|intensive care|critical( care)?|trauma|stat\b|urgent|toxin|toxicity|poison)/i.test(
      t,
    ),
  );
}

// ── Explaining a bill ───────────────────────────────────────────────────────
export interface BillItemInput {
  id?: string;
  lineNo: number;
  description: string;
  category: ItemCategory;
  quantity?: number | null;
  unitPriceCents?: number | null;
  amountCents?: number | null;
  amountLowCents?: number | null;
  amountHighCents?: number | null;
  isOptional?: boolean | null;
}

export interface ItemExplanation {
  itemId: string | null;
  lineNo: number;
  description: string;
  plainEnglish: string | null;
  matchedTerm: string | null;
  source: 'glossary' | 'ai' | 'none';
  unclear: boolean;
  unclearReasons: string[];
  question: string | null;
}

const MISC =
  /\b(misc\.?|miscellaneous|sundr(y|ies)|various|other charges?|services?|supplies|pkg|package|bundle|item|charge)\b/i;

function unclearReasonsFor(item: BillItemInput, matched: boolean): string[] {
  const d = item.description.trim();
  const reasons: string[] = [];
  const words = d.split(/\s+/).filter(Boolean);
  if (!matched && (d.length <= 4 || /^[A-Z0-9\-/.#]{2,12}$/.test(d)))
    reasons.push('The description is a short code or abbreviation.');
  else if (!matched && words.length === 1 && d.length <= 10)
    reasons.push('The description is a single word that could mean several things.');
  if (MISC.test(d) && words.length <= 3)
    reasons.push('The description is general (for example “miscellaneous” or “services”).');
  if (/\b\d{3,}\b/.test(d) && words.length <= 2 && !/\bmg\b|\bml\b/i.test(d))
    reasons.push('The description looks like an internal code.');
  const hasAmount =
    item.amountCents != null || item.amountLowCents != null || item.amountHighCents != null;
  if (!hasAmount && item.category !== 'discount') reasons.push('No amount is shown for this line.');
  if (
    item.quantity != null &&
    item.unitPriceCents != null &&
    item.amountCents != null &&
    Math.abs(Math.round(item.quantity * item.unitPriceCents) - item.amountCents) > 1
  )
    reasons.push('The quantity times the price doesn’t match the line amount.');
  return reasons;
}

export function explainItems(items: BillItemInput[]): ItemExplanation[] {
  return items.map((item) => {
    const g = lookupCharge(item.description);
    const reasons = unclearReasonsFor(item, Boolean(g));
    const unclear = !g || reasons.length > 0;
    const clinicQ = `Could you explain what “${item.description.trim().slice(0, 80)}” covers?`;
    return {
      itemId: item.id ?? null,
      lineNo: item.lineNo,
      description: item.description,
      plainEnglish: g ? `This appears to be: ${g.explanation}` : null,
      matchedTerm: g?.term ?? null,
      source: g ? 'glossary' : 'none',
      unclear,
      unclearReasons: g ? reasons : ['PawPilot doesn’t recognize this wording.', ...reasons],
      question: unclear ? clinicQ : null,
    };
  });
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(the|a|an|of|and|w|with|for|per)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
function similarity(a: string, b: string): number {
  const A = new Set(norm(a).split(' ').filter(Boolean));
  const B = new Set(norm(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}
/** For lining up an estimate with an invoice: "Radiographs" should match "Radiographs 2 views". */
function alignScore(a: string, b: string): number {
  const A = new Set(norm(a).split(' ').filter(Boolean));
  const B = new Set(norm(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return Math.max(inter / (A.size + B.size - inter), (0.8 * inter) / Math.min(A.size, B.size));
}

export interface PossibleDuplicate {
  lineNos: [number, number];
  descriptions: [string, string];
  amountCents: number | null;
  note: string;
}
/**
 * Lines that look alike — same wording (or nearly) and the same amount. These are flagged for a
 * question, never as a mistake: repeated lines are often legitimate (two X-ray views, two days).
 */
export function findPossibleDuplicates(items: BillItemInput[]): PossibleDuplicate[] {
  const out: PossibleDuplicate[] = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]!;
      const b = items[j]!;
      if (a.category === 'tax' || a.category === 'discount') continue;
      const sameAmount = a.amountCents != null && a.amountCents === b.amountCents;
      const sim =
        norm(a.description) === norm(b.description) ? 1 : similarity(a.description, b.description);
      if (sameAmount && sim >= 0.75)
        out.push({
          lineNos: [a.lineNo, b.lineNo],
          descriptions: [a.description, b.description],
          amountCents: a.amountCents ?? null,
          note: 'These lines look alike. It may be correct (for example two views or two days) — it’s worth asking the clinic whether both apply.',
        });
    }
  return out;
}

export interface BillTotalsInput {
  totalCents?: number | null;
  totalLowCents?: number | null;
  totalHighCents?: number | null;
  subtotalCents?: number | null;
  taxCents?: number | null;
  discountCents?: number | null;
  items: BillItemInput[];
}
/** Sum of line amounts (discounts subtract), using the low end of ranges when there's no amount. */
export function sumItems(items: BillItemInput[]): {
  cents: number;
  lowCents: number;
  highCents: number;
} {
  let c = 0;
  let lo = 0;
  let hi = 0;
  for (const it of items) {
    if (it.isOptional) continue;
    const amt = it.amountCents ?? null;
    const low = it.amountLowCents ?? amt ?? 0;
    const high = it.amountHighCents ?? amt ?? low;
    const sign = it.category === 'discount' ? -1 : 1;
    c += sign * (amt ?? low);
    lo += sign * low;
    hi += sign * high;
  }
  return { cents: c, lowCents: lo, highCents: hi };
}

export interface TotalsCheck {
  documentTotalCents: number | null;
  itemsTotalCents: number;
  matches: boolean | null;
  note: string | null;
}
/** Do the lines add up to the total printed on the document? (A paperwork check, not an accusation.) */
export function checkTotals(b: BillTotalsInput): TotalsCheck {
  const items = sumItems(b.items).cents;
  const doc = b.totalCents ?? null;
  if (doc == null || b.items.length === 0)
    return { documentTotalCents: doc, itemsTotalCents: items, matches: null, note: null };
  const matches = Math.abs(doc - items) <= Math.max(100, Math.round(doc * 0.005));
  return {
    documentTotalCents: doc,
    itemsTotalCents: items,
    matches,
    note: matches
      ? null
      : `The listed lines add up to ${formatMoney(items)}, but the total shown is ${formatMoney(doc)}. Some charges may be included in the total without their own line — it’s worth asking which.`,
  };
}

// ── Estimate vs final invoice (M24-B06) ─────────────────────────────────────
export interface DiffRow {
  status: 'same' | 'changed' | 'estimate_only' | 'invoice_only';
  estimateLine: {
    lineNo: number;
    description: string;
    amountCents: number | null;
    lowCents: number | null;
    highCents: number | null;
  } | null;
  invoiceLine: { lineNo: number; description: string; amountCents: number | null } | null;
  differenceCents: number | null;
}
export interface EstimateInvoiceDiff {
  rows: DiffRow[];
  estimateTotalCents: number | null;
  estimateLowCents: number | null;
  estimateHighCents: number | null;
  invoiceTotalCents: number | null;
  differenceCents: number | null;
  aboveEstimateRange: boolean | null;
  summary: string;
}
const bestTotal = (b: BillTotalsInput) =>
  b.totalCents ?? b.totalHighCents ?? (b.items.length ? sumItems(b.items).cents : null);

export function diffEstimateInvoice(
  estimate: BillTotalsInput,
  invoice: BillTotalsInput,
): EstimateInvoiceDiff {
  const used = new Set<number>();
  const rows: DiffRow[] = [];
  for (const e of estimate.items) {
    let best = -1;
    let bestSim = 0;
    invoice.items.forEach((inv, idx) => {
      if (used.has(idx)) return;
      const s =
        norm(e.description) === norm(inv.description)
          ? 1
          : alignScore(e.description, inv.description);
      const bonus = e.category === inv.category && e.category !== 'other' ? 0.1 : 0;
      if (s + bonus > bestSim) {
        bestSim = s + bonus;
        best = idx;
      }
    });
    const eLine = {
      lineNo: e.lineNo,
      description: e.description,
      amountCents: e.amountCents ?? null,
      lowCents: e.amountLowCents ?? null,
      highCents: e.amountHighCents ?? null,
    };
    if (best >= 0 && bestSim >= 0.5) {
      used.add(best);
      const inv = invoice.items[best]!;
      const eAmt = e.amountCents ?? e.amountHighCents ?? e.amountLowCents ?? null;
      const iAmt = inv.amountCents ?? null;
      const inRange =
        iAmt != null &&
        e.amountLowCents != null &&
        e.amountHighCents != null &&
        iAmt >= e.amountLowCents &&
        iAmt <= e.amountHighCents;
      const diff = eAmt != null && iAmt != null ? iAmt - eAmt : null;
      rows.push({
        status: inRange || diff === 0 ? 'same' : 'changed',
        estimateLine: eLine,
        invoiceLine: { lineNo: inv.lineNo, description: inv.description, amountCents: iAmt },
        differenceCents: inRange ? 0 : diff,
      });
    } else
      rows.push({
        status: 'estimate_only',
        estimateLine: eLine,
        invoiceLine: null,
        differenceCents: null,
      });
  }
  invoice.items.forEach((inv, idx) => {
    if (!used.has(idx))
      rows.push({
        status: 'invoice_only',
        estimateLine: null,
        invoiceLine: {
          lineNo: inv.lineNo,
          description: inv.description,
          amountCents: inv.amountCents ?? null,
        },
        differenceCents: inv.amountCents ?? null,
      });
  });
  const eTotal = bestTotal(estimate);
  const iTotal = bestTotal(invoice);
  const high = estimate.totalHighCents ?? null;
  const low = estimate.totalLowCents ?? null;
  const above =
    iTotal == null ? null : high != null ? iTotal > high : eTotal != null ? iTotal > eTotal : null;
  const diff = eTotal != null && iTotal != null ? iTotal - eTotal : null;
  const newLines = rows.filter((r) => r.status === 'invoice_only').length;
  const dropped = rows.filter((r) => r.status === 'estimate_only').length;
  const changed = rows.filter((r) => r.status === 'changed').length;
  const parts: string[] = [];
  if (diff != null)
    parts.push(
      diff === 0
        ? 'The final total matches the estimate.'
        : `The final total is ${formatMoney(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than the estimate${high != null && low != null ? ` range (${formatMoney(low)}–${formatMoney(high)})` : ''}.`,
    );
  if (newLines)
    parts.push(
      `${newLines} line${newLines === 1 ? '' : 's'} on the invoice ${newLines === 1 ? 'wasn’t' : 'weren’t'} on the estimate.`,
    );
  if (dropped)
    parts.push(
      `${dropped} estimated line${dropped === 1 ? '' : 's'} ${dropped === 1 ? 'doesn’t' : 'don’t'} appear on the invoice.`,
    );
  if (changed) parts.push(`${changed} line${changed === 1 ? '' : 's'} changed in price.`);
  if (newLines || changed)
    parts.push(
      'Care plans often change once treatment starts — the clinic can explain each difference.',
    );
  return {
    rows,
    estimateTotalCents: eTotal,
    estimateLowCents: low,
    estimateHighCents: high,
    invoiceTotalCents: iTotal,
    differenceCents: diff,
    aboveEstimateRange: above,
    summary:
      parts.join(' ') ||
      'There isn’t enough detail on both documents to compare them line by line.',
  };
}

// ── Comparing estimates (M24-C) ─────────────────────────────────────────────
export interface ComparableEstimate extends BillTotalsInput {
  id: string;
  label: string; // clinic name or title
  documentDate: string | null;
  exclusions: string | null;
  paymentTerms: string | null;
}
export interface ComparisonCell {
  amountCents: number | null;
  lowCents: number | null;
  highCents: number | null;
  lines: string[];
}
export interface ComparisonRow {
  category: ItemCategory | 'total';
  label: string;
  cells: ComparisonCell[]; // same order as the estimates
  /** True when some estimates list this kind of charge and others don't. */
  differsInScope: boolean;
}
export interface EstimateComparisonResult {
  estimates: { id: string; label: string; documentDate: string | null }[];
  rows: ComparisonRow[];
  totals: ComparisonCell[];
  exclusions: (string | null)[];
  paymentTerms: (string | null)[];
  missingDetails: string[][]; // per estimate
  notice: string;
}

/** Side by side by kind of charge. Never ranks: no "best", no "recommended", no ordering by price. */
export function compareEstimates(list: ComparableEstimate[]): EstimateComparisonResult {
  const rows: ComparisonRow[] = [];
  for (const cat of ITEM_CATEGORIES) {
    const cells = list.map((e) => {
      const its = e.items.filter((i) => i.category === cat);
      if (!its.length) return { amountCents: null, lowCents: null, highCents: null, lines: [] };
      const s = sumItems(
        its.map((i) => ({ ...i, category: cat === 'discount' ? 'other' : i.category })),
      );
      const ranged = its.some((i) => i.amountLowCents != null || i.amountHighCents != null);
      return {
        amountCents: ranged ? null : s.cents,
        lowCents: ranged ? s.lowCents : null,
        highCents: ranged ? s.highCents : null,
        lines: its.map((i) => i.description),
      };
    });
    if (cells.every((c) => !c.lines.length)) continue;
    rows.push({
      category: cat,
      label: ITEM_CATEGORY_LABEL[cat],
      cells,
      differsInScope: cells.some((c) => c.lines.length) && cells.some((c) => !c.lines.length),
    });
  }
  const totals = list.map((e) => {
    const s = e.items.length ? sumItems(e.items) : null;
    const ranged = e.totalLowCents != null || e.totalHighCents != null;
    return {
      amountCents: ranged ? null : (e.totalCents ?? s?.cents ?? null),
      lowCents: ranged ? (e.totalLowCents ?? null) : null,
      highCents: ranged ? (e.totalHighCents ?? null) : null,
      lines: [],
    };
  });
  const missingDetails = list.map((e) => {
    const m: string[] = [];
    if (!e.items.length) m.push('No itemized lines — only a total.');
    if (e.items.length && !e.items.some((i) => i.category === 'medication'))
      m.push('No medication listed.');
    if (e.items.length && !e.items.some((i) => i.category === 'exam_consult'))
      m.push('No exam or consultation listed.');
    if (
      e.items.some((i) => i.category === 'surgery') &&
      !e.items.some((i) => i.category === 'anesthesia')
    )
      m.push('Surgery is listed without a separate anesthesia line.');
    if (
      e.items.some((i) => i.category === 'surgery') &&
      !e.items.some((i) => i.category === 'hospitalization')
    )
      m.push('No hospital stay or aftercare listed.');
    if (e.totalCents == null && e.totalHighCents == null) m.push('No total shown.');
    if (!e.exclusions) m.push('Doesn’t say what isn’t included.');
    const unclear = explainItems(e.items).filter((x) => x.unclear).length;
    if (unclear) m.push(`${unclear} line${unclear === 1 ? '' : 's'} with unclear wording.`);
    return m;
  });
  return {
    estimates: list.map((e) => ({ id: e.id, label: e.label, documentDate: e.documentDate })),
    rows,
    totals,
    exclusions: list.map((e) => e.exclusions),
    paymentTerms: list.map((e) => e.paymentTerms),
    missingDetails,
    notice: BILL_COPY.lowestPrice,
  };
}

// ── Questions for the vet (M24-D) ───────────────────────────────────────────
export const QUESTION_TOPICS = [
  'itemized',
  'complete',
  'extra_costs',
  'alternatives',
  'recurring',
  'follow_up',
  'medication',
  'payment_plans',
  'charge',
  'difference',
  'custom',
] as const;
export type QuestionTopic = (typeof QUESTION_TOPICS)[number];
export interface VetQuestion {
  id: string;
  topic: QuestionTopic;
  text: string;
  why: string | null;
  source: 'pawpilot' | 'owner';
  answered: boolean;
  answerNote: string | null;
}

export const questionSchema = z.object({
  id: z.string().min(1).max(40),
  topic: z.enum(QUESTION_TOPICS),
  text: z.string().trim().min(3, 'Write the question.').max(400),
  why: z.string().max(400).nullable().default(null),
  source: z.enum(['pawpilot', 'owner']).default('owner'),
  answered: z.boolean().default(false),
  answerNote: z.string().trim().max(1000).nullable().default(null),
});
export const questionListSchema = z.object({
  questions: z.array(questionSchema).max(60),
});

interface QuestionContext {
  items: BillItemInput[];
  hasTotal: boolean;
  hasRange: boolean;
  docKind: BillDocKind;
  explanations?: ItemExplanation[];
  duplicates?: PossibleDuplicate[];
  diff?: EstimateInvoiceDiff | null;
  comparisonGaps?: string[];
}

/**
 * Neutral, respectful questions an owner can ask (M24-D11). Each one is about information — none
 * of them questions the vet’s judgment or implies wrongdoing. They all pass `checkBillSafety`.
 */
export function generateQuestions(ctx: QuestionContext): VetQuestion[] {
  const qs: Omit<VetQuestion, 'id' | 'source' | 'answered' | 'answerNote'>[] = [];
  const has = (c: ItemCategory) => ctx.items.some((i) => i.category === c);
  if (!ctx.items.length)
    qs.push({
      topic: 'itemized',
      text: 'Could I have an itemized estimate that lists each part of the care and its cost?',
      why: 'This document shows a total without separate lines.',
    });
  else
    qs.push({
      topic: 'itemized',
      text: 'Is this the fully itemized estimate, or are some charges grouped together?',
      why: null,
    });
  qs.push({
    topic: 'complete',
    text: 'Does this estimate include everything you expect for this visit or procedure?',
    why: null,
  });
  qs.push({
    topic: 'extra_costs',
    text: ctx.hasRange
      ? 'What would make the final cost land closer to the higher end of the range?'
      : 'Are there additional costs that might come up once treatment starts, and how would you let me know?',
    why: ctx.hasRange ? 'The estimate gives a range rather than a single total.' : null,
  });
  qs.push({
    topic: 'alternatives',
    text: 'Are there other treatment approaches we could discuss, and how would their costs compare?',
    why: null,
  });
  qs.push({
    topic: 'recurring',
    text: 'Which of these costs are one-time, and which might repeat (for example rechecks or ongoing medication)?',
    why: null,
  });
  qs.push({
    topic: 'follow_up',
    text: has('exam_consult')
      ? 'Are follow-up or recheck visits included, or charged separately?'
      : 'Will there be follow-up visits, and are they included in this estimate?',
    why: null,
  });
  qs.push({
    topic: 'medication',
    text: has('medication')
      ? 'Are the medications to take home included here, or will they be added later?'
      : 'Are medication costs included in this estimate?',
    why: has('medication') ? null : 'No medication is listed.',
  });
  qs.push({
    topic: 'payment_plans',
    text: 'Do you offer payment plans, or accept any financing options?',
    why: null,
  });
  for (const e of (ctx.explanations ?? []).filter((x) => x.unclear).slice(0, 6))
    qs.push({
      topic: 'charge',
      text: e.question ?? `Could you explain the charge for “${e.description}”?`,
      why: e.unclearReasons[0] ?? null,
    });
  for (const d of (ctx.duplicates ?? []).slice(0, 3))
    qs.push({
      topic: 'charge',
      text: `I see “${d.descriptions[0]}” listed more than once — could you help me understand each one?`,
      why: 'These lines look alike.',
    });
  if (ctx.diff && ctx.diff.rows.some((r) => r.status === 'invoice_only' || r.status === 'changed'))
    qs.push({
      topic: 'difference',
      text: 'Could you walk me through how the final bill differs from the estimate?',
      why: ctx.diff.summary,
    });
  for (const g of new Set(ctx.comparisonGaps ?? []))
    if (/medication/i.test(g)) continue;
    else if (/anesthesia/i.test(g))
      qs.push({ topic: 'complete', text: 'Is anesthesia included in the surgery price?', why: g });
    else if (/hospital/i.test(g))
      qs.push({
        topic: 'complete',
        text: 'Does the estimate include the hospital stay and aftercare?',
        why: g,
      });
  const seen = new Set<string>();
  return qs
    .filter((q) => (seen.has(q.text) ? false : (seen.add(q.text), true)))
    .filter((q) => checkBillSafety(q.text).ok)
    .map((q, i) => ({
      ...q,
      id: `q${i + 1}`,
      source: 'pawpilot',
      answered: false,
      answerNote: null,
    }));
}

// ── Estimate input schemas ──────────────────────────────────────────────────
const centsN = z.number().int().min(0).max(100_000_000).nullish();
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const estimateItemSchema = z
  .object({
    id: z.uuid().optional(),
    description: z.string().trim().min(1, 'Describe the line as it’s written.').max(300),
    category: z.enum(ITEM_CATEGORIES).optional(),
    quantity: z.number().min(0).max(100_000).nullish(),
    unitPriceCents: centsN,
    amountCents: centsN,
    amountLowCents: centsN,
    amountHighCents: centsN,
    isOptional: z.boolean().nullish(),
    isDeclined: z.boolean().nullish(),
  })
  .refine(
    (v) =>
      v.amountLowCents == null ||
      v.amountHighCents == null ||
      v.amountLowCents <= v.amountHighCents,
    {
      path: ['amountHighCents'],
      message: 'The high end must be at least the low end.',
    },
  );

const estimateFields = {
  petId: z.uuid('Choose a pet.'),
  docKind: z.enum(DOC_KINDS),
  title: text(120),
  documentId: z.uuid().nullish(),
  clinicName: text(160),
  clinicContactId: z.uuid().nullish(),
  documentDate: isoDate.nullish(),
  subtotalCents: centsN,
  taxCents: centsN,
  feesCents: centsN,
  discountCents: centsN,
  totalCents: centsN,
  totalLowCents: centsN,
  totalHighCents: centsN,
  paymentTerms: text(1000),
  exclusions: text(2000),
  notes: text(4000),
  relatedEstimateId: z.uuid().nullish(),
  items: z.array(estimateItemSchema).max(300),
};
const rangeOk = (v: { totalLowCents?: number | null; totalHighCents?: number | null }) =>
  v.totalLowCents == null || v.totalHighCents == null || v.totalLowCents <= v.totalHighCents;
export const estimateCreateSchema = z
  .object({
    ...estimateFields,
    items: estimateFields.items.default([]),
    fromReadyDocumentId: z.uuid().optional(),
  })
  .refine(rangeOk, {
    path: ['totalHighCents'],
    message: 'The high end must be at least the low end.',
  });
export const estimateUpdateSchema = z
  .object(estimateFields)
  .omit({ petId: true })
  .partial()
  .refine(rangeOk, {
    path: ['totalHighCents'],
    message: 'The high end must be at least the low end.',
  });
export const estimateConfirmSchema = z.object({ confirmed: z.boolean() });

export interface EstimateItemDto {
  id: string;
  lineNo: number;
  description: string;
  category: ItemCategory;
  quantity: number | null;
  unitPriceCents: number | null;
  amountCents: number | null;
  amountLowCents: number | null;
  amountHighCents: number | null;
  isOptional: boolean | null;
  isDeclined: boolean | null;
  provenance: string;
  confidence: number | null;
}
export interface EstimateDto {
  id: string;
  petId: string;
  petName: string;
  docKind: BillDocKind;
  title: string | null;
  label: string;
  documentId: string | null;
  documentTitle: string | null;
  clinicName: string | null;
  clinicContactId: string | null;
  documentDate: string | null;
  subtotalCents: number | null;
  taxCents: number | null;
  feesCents: number | null;
  discountCents: number | null;
  totalCents: number | null;
  totalLowCents: number | null;
  totalHighCents: number | null;
  paymentTerms: string | null;
  exclusions: string | null;
  notes: string | null;
  provenance: string;
  confirmed: boolean;
  confirmedAt: string | null;
  relatedEstimateId: string | null;
  items: EstimateItemDto[];
  totalsCheck: TotalsCheck;
  urgent: boolean;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface BillAnalysisDto {
  id: string;
  estimateId: string;
  method: 'glossary' | 'ai';
  explanations: ItemExplanation[];
  possibleDuplicates: PossibleDuplicate[];
  totalsCheck: TotalsCheck;
  diff: EstimateInvoiceDiff | null;
  safety: { replaced: number; urgent: boolean };
  notice: string;
  createdAt: string;
}

export const comparisonCreateSchema = z.object({
  petId: z.uuid(),
  title: z.string().trim().min(1).max(120).default('Estimate comparison'),
  estimateIds: z
    .array(z.uuid())
    .min(2, 'Choose at least two estimates.')
    .max(4, 'Compare up to four estimates.'),
  notes: text(4000),
});
export const comparisonUpdateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  estimateIds: z.array(z.uuid()).min(2).max(4).optional(),
  notes: text(4000),
});
export interface ComparisonDto {
  id: string;
  petId: string;
  petName: string;
  title: string;
  estimateIds: string[];
  notes: string | null;
  result: EstimateComparisonResult;
  canEdit: boolean;
  updatedAt: string;
}
export interface QuestionListDto {
  id: string;
  petId: string;
  contextType: 'estimate' | 'comparison' | 'general';
  contextId: string | null;
  title: string;
  questions: VetQuestion[];
  canEdit: boolean;
  updatedAt: string;
}

// ── Assistance directory (M24-E) ────────────────────────────────────────────
export const PROGRAM_TYPES = [
  'nonprofit_assistance',
  'emergency_assistance',
  'low_cost_clinic',
  'teaching_hospital',
  'payment_plan',
  'breed_specific',
  'condition_specific',
  'local_resource',
  'other',
] as const;
export type ProgramType = (typeof PROGRAM_TYPES)[number];
export const PROGRAM_TYPE_LABEL: Record<ProgramType, string> = {
  nonprofit_assistance: 'Nonprofit help with vet bills',
  emergency_assistance: 'Emergency care assistance',
  low_cost_clinic: 'Low-cost clinics',
  teaching_hospital: 'Veterinary teaching hospitals',
  payment_plan: 'Payment plans and financing',
  breed_specific: 'Breed-specific help',
  condition_specific: 'Help for specific conditions',
  local_resource: 'Local support',
  other: 'Other resources',
};

export const assistanceSearchSchema = z.object({
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}$/, 'Enter a 5-digit US ZIP code.'),
  types: z.array(z.enum(PROGRAM_TYPES)).max(PROGRAM_TYPES.length).optional(),
  species: z.enum(['dog', 'cat']).optional(),
  radiusMiles: z.coerce.number().int().min(10).max(500).default(150),
  q: z.string().trim().max(80).optional(),
});

export interface ProgramDto {
  id: string;
  slug: string;
  name: string;
  organization: string;
  programType: ProgramType;
  typeLabel: string;
  description: string;
  websiteUrl: string;
  applicationUrl: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  coverageScope: 'national' | 'state' | 'regional' | 'local';
  serviceArea: string;
  eligibility: string | null;
  applicationRequirements: string | null;
  species: string[];
  sourceUrls: string[];
  lastVerifiedAt: string;
  distanceMiles: number | null;
}
export interface AssistanceSearchResultDto {
  zip: string;
  place: { city: string; state: string } | null;
  results: ProgramDto[];
  notice: string;
  attribution: string;
}

export const issueReportSchema = z.object({
  kind: z.enum(['outdated', 'wrong_contact', 'closed', 'eligibility_changed', 'other']),
  note: z.string().trim().max(1000).nullish(),
});

// Admin curation (directory editors).
export const programWriteSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]{2,80}$/, 'Lowercase letters, numbers and dashes.'),
    name: z.string().trim().min(1).max(160),
    organization: z.string().trim().min(1).max(160),
    programType: z.enum(PROGRAM_TYPES),
    description: z.string().trim().min(1).max(2000),
    websiteUrl: z.url().startsWith('https://', 'Use an https:// link.'),
    applicationUrl: z.url().startsWith('https://').nullish(),
    phone: text(40),
    email: z.email().nullish(),
    address: text(300),
    city: text(80),
    state: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullish(),
    latitude: z.number().min(-90).max(90).nullish(),
    longitude: z.number().min(-180).max(180).nullish(),
    coverageScope: z.enum(['national', 'state', 'regional', 'local']),
    serviceStates: z
      .array(z.string().regex(/^[A-Z]{2}$/))
      .max(60)
      .default([]),
    serviceRadiusMiles: z.number().int().min(1).max(500).nullish(),
    eligibility: text(2000),
    applicationRequirements: text(2000),
    species: z
      .array(z.enum(['dog', 'cat']))
      .min(1)
      .default(['dog', 'cat']),
    sourceUrls: z
      .array(z.url().startsWith('https://'))
      .min(1, 'Add at least one source link.')
      .max(10),
    verificationNotes: text(2000),
  })
  .refine((v) => v.coverageScope !== 'state' || v.serviceStates.length > 0, {
    path: ['serviceStates'],
    message: 'Choose the states it serves.',
  });
export const programVerifySchema = z.object({
  action: z.enum(['verify', 'pause', 'retire', 'unverify']),
  notes: z.string().trim().max(2000).nullish(),
});
export interface AdminProgramDto extends Omit<
  ProgramDto,
  'lastVerifiedAt' | 'distanceMiles' | 'typeLabel' | 'serviceArea'
> {
  status: 'active' | 'paused' | 'unverified' | 'retired';
  lastVerifiedAt: string | null;
  verifiedByName: string | null;
  verificationNotes: string | null;
  latitude: number | null;
  longitude: number | null;
  serviceStates: string[];
  serviceRadiusMiles: number | null;
  openReports: number;
  updatedAt: string;
}
export interface IssueReportDto {
  id: string;
  programId: string;
  programName: string;
  kind: string;
  note: string | null;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

// ── Applications (M24-F) ────────────────────────────────────────────────────
export const APPLICATION_STATUSES = [
  'saved',
  'preparing',
  'submitted',
  'awaiting_decision',
  'approved',
  'denied',
  'withdrawn',
  'closed',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  saved: 'Saved',
  preparing: 'Getting ready',
  submitted: 'You applied',
  awaiting_decision: 'Waiting to hear back',
  approved: 'Approved',
  denied: 'Not approved',
  withdrawn: 'Withdrawn',
  closed: 'Closed',
};
export const APP_DOC_ROLES = [
  'invoice',
  'estimate',
  'medical_record',
  'income_proof',
  'other',
] as const;
export type AppDocRole = (typeof APP_DOC_ROLES)[number];
export const APP_DOC_ROLE_LABEL: Record<AppDocRole, string> = {
  invoice: 'Invoices',
  estimate: 'Estimates',
  medical_record: 'Medical records',
  income_proof: 'Proof of income',
  other: 'Other documents',
};

export const checklistItemSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().min(1).max(200),
  done: z.boolean().default(false),
});
const appFields = {
  petId: z.uuid().nullish(),
  status: z.enum(APPLICATION_STATUSES),
  checklist: z.array(checklistItemSchema).max(50),
  appliedOn: isoDate.nullish(),
  decisionOn: isoDate.nullish(),
  followUpOn: isoDate.nullish(),
  amountRequestedCents: centsN,
  amountReceivedCents: centsN,
  contactName: text(120),
  contactPhone: text(40),
  contactEmail: z
    .email()
    .nullish()
    .or(z.literal('').transform(() => null)),
  notes: text(4000),
  remindFollowUp: z.boolean(),
};
export const applicationCreateSchema = z
  .object({
    ...appFields,
    status: appFields.status.default('saved'),
    checklist: appFields.checklist.optional(),
    remindFollowUp: appFields.remindFollowUp.default(true),
    householdId: z.uuid().optional(),
    programId: z.uuid().nullish(),
    /** For a program that isn't in the directory (the owner types it in). */
    customProgram: z
      .object({
        name: z.string().trim().min(1).max(160),
        organization: text(160),
        websiteUrl: z.url().nullish(),
        phone: text(40),
        email: z.email().nullish(),
        applicationRequirements: text(2000),
      })
      .optional(),
  })
  .refine((v) => Boolean(v.programId) !== Boolean(v.customProgram), {
    path: ['programId'],
    message: 'Choose a program from the directory or enter one yourself.',
  });
export const applicationUpdateSchema = z.object(appFields).partial();
export const applicationDocumentsSchema = z.object({
  documents: z.array(z.object({ documentId: z.uuid(), role: z.enum(APP_DOC_ROLES) })).max(40),
});

export interface ApplicationDto {
  id: string;
  petId: string | null;
  petName: string | null;
  programId: string | null;
  program: {
    name: string;
    organization: string | null;
    websiteUrl: string | null;
    applicationUrl: string | null;
    phone: string | null;
    email: string | null;
    eligibility: string | null;
    applicationRequirements: string | null;
    lastVerifiedAt: string | null;
    fromDirectory: boolean;
  };
  status: ApplicationStatus;
  checklist: { id: string; label: string; done: boolean }[];
  appliedOn: string | null;
  decisionOn: string | null;
  followUpOn: string | null;
  amountRequestedCents: number | null;
  amountReceivedCents: number | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  notes: string | null;
  remindFollowUp: boolean;
  documents: {
    documentId: string;
    title: string;
    role: AppDocRole;
    documentDate: string | null;
    petName: string;
  }[];
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A starting checklist for a saved program; the owner edits it. */
export function defaultApplicationChecklist(
  requirements: string | null,
): { id: string; label: string; done: boolean }[] {
  const base = [
    'Read the eligibility rules on the program’s website',
    'Get a written estimate or invoice from your clinic',
  ];
  const r = (requirements ?? '').toLowerCase();
  if (/income|tax return|pay ?stub|w-?2|benefit|snap|ssi|medicaid/.test(r))
    base.push('Gather proof of income or benefits');
  if (/vet|veterinar|clinic|diagnos|medical record/.test(r))
    base.push('Ask your clinic for the medical records the program needs');
  if (/photo|picture/.test(r)) base.push('Take a photo of your pet if the program asks for one');
  if (/id\b|identification|driver/.test(r)) base.push('Have a photo ID ready');
  base.push('Fill in and send the application yourself');
  base.push('Write down the date you applied');
  return base.map((label, i) => ({ id: `c${i + 1}`, label, done: false }));
}

// ── Out-of-pocket (M24-G) ───────────────────────────────────────────────────
export const costCaseSchema = z.object({
  petId: z.uuid(),
  title: z.string().trim().min(1, 'Give it a short name.').max(120),
  estimateId: z.uuid().nullish(),
  finalInvoiceId: z.uuid().nullish(),
  insuranceClaimId: z.uuid().nullish(),
  assistanceApplicationId: z.uuid().nullish(),
  estimatedCents: centsN,
  billedCents: centsN,
  insuranceReimbursedCents: centsN,
  assistanceReceivedCents: centsN,
  paidCents: centsN,
  notes: text(4000),
});
export const costCaseUpdateSchema = costCaseSchema.omit({ petId: true }).partial();

export type FigureSource =
  | 'linked_estimate'
  | 'linked_invoice'
  | 'linked_claim'
  | 'linked_application'
  | 'you_entered'
  | 'none';
export interface Figure {
  cents: number | null;
  source: FigureSource;
  /** "estimate" for anything that isn't a confirmed bill or a received payment. */
  basis: 'estimate' | 'confirmed';
}
export interface OutOfPocket {
  estimated: Figure;
  billed: Figure;
  insuranceReimbursed: Figure;
  assistanceReceived: Figure;
  paid: Figure;
  remainingCents: number | null;
  remainingBasis: 'estimate' | 'confirmed' | null;
  note: string;
}
export function computeOutOfPocket(
  f: Omit<OutOfPocket, 'remainingCents' | 'remainingBasis' | 'note'>,
): OutOfPocket {
  const base = f.billed.cents ?? f.estimated.cents;
  if (base == null)
    return {
      ...f,
      remainingCents: null,
      remainingBasis: null,
      note: 'Add an estimate or the final bill to see what’s left to pay.',
    };
  const minus = (f.insuranceReimbursed.cents ?? 0) + (f.assistanceReceived.cents ?? 0);
  const remaining = Math.max(0, base - minus);
  const basis = f.billed.cents != null ? 'confirmed' : 'estimate';
  const note =
    basis === 'estimate'
      ? 'Based on the estimate — the final bill may be different.'
      : base - minus < 0
        ? 'Reimbursement and assistance add up to more than the bill.'
        : 'Based on the bill, minus the reimbursement and assistance you entered as received.';
  return { ...f, remainingCents: remaining, remainingBasis: basis, note };
}
export interface CostCaseDto {
  id: string;
  petId: string;
  petName: string;
  title: string;
  estimateId: string | null;
  finalInvoiceId: string | null;
  insuranceClaimId: string | null;
  assistanceApplicationId: string | null;
  manual: {
    estimatedCents: number | null;
    billedCents: number | null;
    insuranceReimbursedCents: number | null;
    assistanceReceivedCents: number | null;
    paidCents: number | null;
  };
  notes: string | null;
  outOfPocket: OutOfPocket;
  canEdit: boolean;
  updatedAt: string;
}

/** Vet Bill Rescue home (M24-H): what the owner has so far. */
export interface BillRescueOverviewDto {
  estimates: EstimateDto[];
  comparisons: { id: string; title: string; petName: string; count: number; updatedAt: string }[];
  questionLists: { id: string; title: string; petName: string; count: number; updatedAt: string }[];
  applications: ApplicationDto[];
  cases: CostCaseDto[];
  vetCostHistory: { month: string; actualCents: number }[];
  ready: number;
  planAllows: { vetBillRescue: boolean; assistanceFinder: boolean };
}
