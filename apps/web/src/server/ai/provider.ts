import 'server-only';
import { AppError } from '@pawpilot/shared';
import { aiConfigured, env } from '../env';

/**
 * The only door to the AI service. Everything else in the app talks to this interface, so the
 * provider can be swapped and the tests can point it at a local stand-in.
 *
 * Privacy (SECURITY_PLAN.md §8): requests send only what the task needs, with `store: false`,
 * and nothing about the user's identity. Prompts and document text are never logged.
 */

export type ContentPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' | 'original' };

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}

export interface StructuredRequest {
  model: string;
  instructions: string;
  content: ContentPart[];
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type StreamEvent =
  { type: 'delta'; text: string } | { type: 'done'; usage: Usage; model: string };

export interface AiProvider {
  structured<T>(req: StructuredRequest): Promise<{ data: T; usage: Usage; model: string }>;
  stream(req: {
    model: string;
    instructions: string;
    messages: ChatMessage[];
    maxOutputTokens?: number;
    signal?: AbortSignal;
  }): AsyncIterable<StreamEvent>;
  embed(texts: string[], model: string): Promise<{ vectors: number[][]; usage: Usage }>;
}

/** Errors worth retrying later (busy, rate-limited, timed out). */
export class AiRetryableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiRetryableError';
  }
}

/** The AI account's spending limit was reached: pause and try much later. */
export class AiBudgetError extends Error {
  constructor() {
    super('AI spending limit reached');
    this.name = 'AiBudgetError';
  }
}

const TIMEOUT_MS = 120_000;

async function call(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  signal?.addEventListener('abort', () => ctl.abort(), { once: true });
  let res: Response;
  try {
    res = await fetch(`${env.openaiBaseUrl}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.openaiApiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (signal?.aborted) throw e;
    throw new AiRetryableError('The AI service did not respond in time.');
  }
  clearTimeout(timer);
  if (res.status === 429) {
    // The OpenAI account's own hard spending limit (or prepaid credit) has been reached.
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    const code = body?.error?.code ?? '';
    if (/spend_limit_exceeded|credit_balance_exhausted|insufficient_quota/.test(code))
      throw new AiBudgetError();
    throw new AiRetryableError('The AI service is busy (429).');
  }
  if (res.status >= 500) {
    throw new AiRetryableError(`The AI service is busy (${res.status}).`);
  }
  if (!res.ok) {
    // 4xx other than 429: our request was rejected. Log the status only (no content).
    console.error(`[ai] request rejected with status ${res.status}`);
    throw new AppError('UPSTREAM_UNAVAILABLE', 'The AI service rejected the request.');
  }
  return res;
}

function usageOf(u: unknown): Usage {
  const x = (u ?? {}) as {
    input_tokens?: number;
    output_tokens?: number;
    input_tokens_details?: { cached_tokens?: number };
    prompt_tokens?: number;
    total_tokens?: number;
  };
  return {
    inputTokens: x.input_tokens ?? x.prompt_tokens ?? 0,
    outputTokens: x.output_tokens ?? 0,
    cachedTokens: x.input_tokens_details?.cached_tokens ?? 0,
  };
}

function outputText(json: {
  output_text?: string;
  output?: { type?: string; content?: { type?: string; text?: string; refusal?: string }[] }[];
}): { text: string; refusal: string | null } {
  if (typeof json.output_text === 'string') return { text: json.output_text, refusal: null };
  let text = '';
  let refusal: string | null = null;
  for (const item of json.output ?? []) {
    if (item.type !== 'message') continue;
    for (const c of item.content ?? []) {
      if (c.type === 'output_text' && c.text) text += c.text;
      if (c.type === 'refusal') refusal = c.refusal ?? 'refused';
    }
  }
  return { text, refusal };
}

export const openAiProvider: AiProvider = {
  async structured<T>(req: StructuredRequest) {
    const res = await call('/responses', {
      model: req.model,
      instructions: req.instructions,
      input: [{ role: 'user', content: req.content }],
      text: {
        format: { type: 'json_schema', name: req.schemaName, strict: true, schema: req.schema },
      },
      max_output_tokens: req.maxOutputTokens ?? 16000,
      store: false,
    });
    const json = (await res.json()) as Parameters<typeof outputText>[0] & {
      status?: string;
      usage?: unknown;
      model?: string;
      incomplete_details?: { reason?: string };
    };
    const usage = usageOf(json.usage);
    const { text, refusal } = outputText(json);
    if (refusal)
      throw new AppError('UPSTREAM_UNAVAILABLE', 'The AI declined to read this document.');
    if (json.status === 'incomplete')
      throw new AppError(
        'UPSTREAM_UNAVAILABLE',
        'The document was too long for the AI to finish reading.',
      );
    try {
      return { data: JSON.parse(text) as T, usage, model: json.model ?? req.model };
    } catch {
      throw new AiRetryableError('The AI returned an unreadable answer.');
    }
  },

  async *stream(req) {
    const res = await call(
      '/responses',
      {
        model: req.model,
        instructions: req.instructions,
        input: req.messages.map((m) => ({ role: m.role, content: m.content })),
        max_output_tokens: req.maxOutputTokens ?? 1500,
        stream: true,
        store: false,
      },
      req.signal,
    );
    if (!res.body) throw new AiRetryableError('No response from the AI service.');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let usage: Usage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
    let model = req.model;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const data = block
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .join('');
        if (!data || data === '[DONE]') continue;
        let evt: { type?: string; delta?: string; response?: { usage?: unknown; model?: string } };
        try {
          evt = JSON.parse(data);
        } catch {
          continue;
        }
        if (evt.type === 'response.output_text.delta' && evt.delta)
          yield { type: 'delta', text: evt.delta };
        if (evt.type === 'response.completed' || evt.type === 'response.incomplete') {
          usage = usageOf(evt.response?.usage);
          model = evt.response?.model ?? model;
        }
        if (evt.type === 'response.failed' || evt.type === 'error')
          throw new AiRetryableError('The AI service stopped while answering.');
      }
    }
    yield { type: 'done', usage, model };
  },

  async embed(texts, model) {
    const res = await call('/embeddings', { model, input: texts });
    const json = (await res.json()) as {
      data: { index: number; embedding: number[] }[];
      usage?: unknown;
    };
    const vectors = [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    return { vectors, usage: usageOf(json.usage) };
  },
};

let override: AiProvider | null = null;
/** Tests only. */
export function setAiProviderForTests(p: AiProvider | null) {
  override = p;
}

export function aiProvider(): AiProvider | null {
  if (override) return override;
  return aiConfigured() ? openAiProvider : null;
}

export function aiAvailable(): boolean {
  return Boolean(override) || aiConfigured();
}
