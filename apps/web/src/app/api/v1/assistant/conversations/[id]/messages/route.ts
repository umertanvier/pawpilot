import { assistantMessageSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { answerStream, prepareQuestion } from '@/server/services/assistant';

export const maxDuration = 120;

/**
 * Ask the assistant. The answer streams back as Server-Sent Events:
 *   meta  → your saved question (+ emergency flag)
 *   delta → the next piece of the answer
 *   done  → the saved answer with its document citations
 *   error → a plain-English problem
 */
export const POST = apiRoute(
  { auth: 'required', body: assistantMessageSchema, rateLimit: { name: 'assistant', by: 'user' } },
  async ({ auth, params, body, req }) => {
    const setup = await prepareQuestion(auth!, parseId(params.id));
    const encoder = new TextEncoder();
    const ctl = new AbortController();
    req.signal.addEventListener('abort', () => ctl.abort(), { once: true });
    const events = answerStream(auth!, setup, body.content, ctl.signal);
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { value, done } = await events.next();
        if (done) return controller.close();
        controller.enqueue(
          encoder.encode(`event: ${value.type}\ndata: ${JSON.stringify(value)}\n\n`),
        );
      },
      async cancel() {
        ctl.abort();
        await events.return(undefined);
      },
    });
    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store, no-transform',
        'x-accel-buffering': 'no',
      },
    });
  },
);
