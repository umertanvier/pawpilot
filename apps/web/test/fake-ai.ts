/**
 * TEST DOUBLE for the AI service, used only by the API integration tests. Each test decides
 * exactly what "the AI" returns, so the app's own logic (validation, review, permissions,
 * quotas, safety) can be checked precisely. Never used by the running app.
 */
import { FIELD_KEYS, LIST_KINDS } from '@pawpilot/shared';
import type { RawExtraction, RawField } from '@/server/ai/extraction';
import { AiRetryableError, type AiProvider, type StructuredRequest } from '@/server/ai/provider';

export const f = (value: string | null, opts: Partial<Omit<RawField, 'value'>> = {}): RawField => ({
  value,
  page: opts.page ?? (value ? 1 : null),
  quote: opts.quote === undefined ? value : opts.quote,
  confidence: opts.confidence ?? (value ? 0.95 : 0),
});

export function emptyRaw(): RawExtraction {
  return {
    document_type: 'other',
    type_confidence: 0.9,
    summary: '',
    pet_names: [],
    fields: Object.fromEntries(FIELD_KEYS.map((k) => [k, f(null)])) as RawExtraction['fields'],
    lists: Object.fromEntries(LIST_KINDS.map((k) => [k, []])) as unknown as RawExtraction['lists'],
    currency: 'USD',
    injection_detected: false,
    page_texts: [],
  };
}

export interface FakeAi extends AiProvider {
  calls: { structured: StructuredRequest[]; stream: number; embed: number };
  nextExtraction: RawExtraction | ((req: StructuredRequest) => RawExtraction);
  failNext: number; // how many upcoming structured calls should fail as "busy"
  answer: string;
  lastStreamInput: string;
}

export function fakeAi(): FakeAi {
  const ai: FakeAi = {
    calls: { structured: [], stream: 0, embed: 0 },
    nextExtraction: emptyRaw(),
    failNext: 0,
    answer: 'Here is what I found [D1].',
    lastStreamInput: '',
    async structured<T>(req: StructuredRequest) {
      ai.calls.structured.push(req);
      if (ai.failNext > 0) {
        ai.failNext--;
        throw new AiRetryableError('busy');
      }
      const data =
        typeof ai.nextExtraction === 'function' ? ai.nextExtraction(req) : ai.nextExtraction;
      return {
        data: structuredClone(data) as T,
        usage: { inputTokens: 1200, outputTokens: 300, cachedTokens: 0 },
        model: req.model,
      };
    },
    async *stream(req) {
      ai.calls.stream++;
      ai.lastStreamInput = req.messages.at(-1)?.content ?? '';
      for (const piece of ai.answer.match(/[\s\S]{1,12}/g) ?? [])
        yield { type: 'delta', text: piece };
      yield {
        type: 'done',
        usage: { inputTokens: 900, outputTokens: 80, cachedTokens: 0 },
        model: req.model,
      };
    },
    async embed(texts) {
      ai.calls.embed++;
      return {
        vectors: texts.map((t) => {
          const v = new Array(1536).fill(0);
          for (const w of t.toLowerCase().split(/\W+/))
            if (w) v[(w.charCodeAt(0) * 31 + w.length) % 1536] += 1;
          const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
          return v.map((x) => x / norm);
        }),
        usage: {
          inputTokens: Math.ceil(texts.join(' ').length / 4),
          outputTokens: 0,
          cachedTokens: 0,
        },
      };
    },
  };
  return ai;
}
