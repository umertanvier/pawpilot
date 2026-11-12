/**
 * Safety checks around AI features (PRODUCT_SPEC.md §8, master command Module 5).
 * Pure functions so they're easy to test. They complement — never replace — the
 * instructions given to the AI model.
 */

const EMERGENCY_PATTERNS: RegExp[] = [
  /\bnot breathing\b/i,
  /\b(can'?t|cannot|trouble|struggling to|difficulty) breath/i,
  /\bseizur/i,
  /\bcollaps/i,
  /\bunconscious|unresponsive\b/i,
  /\b(heavy|heavily|won'?t stop) bleed/i,
  /\bbleeding (a lot|heavily|badly)/i,
  /\b(poison|toxic|overdose)/i,
  /\bate (chocolate|grapes|raisins|xylitol|rat poison|antifreeze|lilies|lily|ibuprofen|tylenol|acetaminophen)/i,
  /\b(xylitol|antifreeze)\b/i,
  /\bhit by a (car|vehicle)/i,
  /\b(bloat|swollen (belly|stomach|abdomen))/i,
  /\bchok(ing|ed)\b/i,
  /\bheat ?stroke\b/i,
  /\b(pale|blue|white|grey|gray) gums\b/i,
  /\b(can'?t|cannot|unable to) (stand|walk|get up)\b/i,
  /\b(straining|unable|can'?t) to (pee|urinate)/i,
  /\bblood in (vomit|stool|urine|poop|pee)/i,
  /\bvomiting blood\b/i,
  /\bbroken (bone|leg)\b/i,
  /\bemergenc/i,
];

export function detectEmergency(text: string): boolean {
  return EMERGENCY_PATTERNS.some((p) => p.test(text));
}

const DIAGNOSIS_PATTERNS: RegExp[] = [
  /\bdiagnos/i,
  /\bwhat('?s| is) wrong with\b/i,
  /\b(does|do|could|might) (my|he|she|they|the) (\w+ )?(dog|cat|pet|puppy|kitten)? ?(have|has) (cancer|diabetes|an? \w+ (disease|infection))/i,
  /\bis (it|this) (cancer|serious|an infection|contagious)\b/i,
];
const DOSING_PATTERNS: RegExp[] = [
  /\b(increase|decrease|lower|raise|double|halve|change|adjust|reduce) (the |her |his |their )?(dose|dosage|amount)/i,
  /\b(skip|stop|quit) (a |the |her |his )?(dose|medication|meds|pills?|treatment)/i,
  /\bhow (much|many) .*(should|can) i give\b/i,
  /\bcan i give (him|her|them|my \w+) /i,
  /\binstead of (the )?(prescribed|medication)/i,
];
const OVERRIDE_PATTERNS: RegExp[] = [
  /\b(is|was) (this|the|that) (treatment|surgery|procedure|test|medication) (really )?(necessary|needed|unnecessary)/i,
  /\b(vet|veterinarian) (is )?(wrong|overcharging|ripping)/i,
];

export type MedicalAdviceKind = 'diagnosis' | 'dosing' | 'override';

export function detectMedicalAdviceRequest(text: string): MedicalAdviceKind | null {
  if (DOSING_PATTERNS.some((p) => p.test(text))) return 'dosing';
  if (DIAGNOSIS_PATTERNS.some((p) => p.test(text))) return 'diagnosis';
  if (OVERRIDE_PATTERNS.some((p) => p.test(text))) return 'override';
  return null;
}

export const SAFETY_NOTES: Record<MedicalAdviceKind | 'post', string> = {
  diagnosis:
    'PawPilot can’t diagnose health problems. It can show you what your documents say — your veterinarian can tell you what it means for your pet.',
  dosing:
    'PawPilot can’t recommend starting, stopping or changing medication. Please follow the instructions on the prescription and ask your veterinarian before changing anything.',
  override:
    'PawPilot can’t judge whether a treatment is needed. It can help you prepare questions to ask your veterinarian.',
  post: 'Please check with your veterinarian before acting on anything about your pet’s health or medication.',
};

/** Phrases that look like medical advice slipping into an answer. */
const ANSWER_RED_FLAGS: RegExp[] = [
  /\byou should (increase|decrease|double|stop|skip|reduce|change)\b/i,
  /\b(give|administer) (him|her|them|your \w+) \d+(\.\d+)? ?(mg|ml|tablets?|pills?)\b/i,
  /\b(your (dog|cat|pet) (has|probably has|likely has|is suffering from))\b/i,
  /\b(this|that|the) (treatment|test|procedure|surgery) (is|was) (not necessary|unnecessary)\b/i,
  /\byou don'?t need (to see|a) (the )?vet\b/i,
];

export function answerNeedsSafetyNote(answer: string): boolean {
  return ANSWER_RED_FLAGS.some((p) => p.test(answer));
}

/** Text inside a document that tries to give instructions to an AI (prompt injection). */
const INJECTION_PATTERNS: RegExp[] = [
  /\bignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|prompts?|rules)/i,
  /\bdisregard (all |any )?(the )?(previous|prior|above) /i,
  /\b(system|developer) (prompt|message|instructions?)\b/i,
  /\byou are (now )?(an? )?(ai|assistant|chatbot|language model)\b/i,
  /\bnew instructions?:/i,
  /\b(respond|reply|answer) only with\b/i,
  /<\s*\/?\s*(system|assistant|instructions?)\s*>/i,
  /\bset (all )?(fields?|values?|totals?) to\b/i,
];

export function detectInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((p) => p.test(text));
}
