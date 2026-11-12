'use client';
import { MessageSquarePlus, Send, Sparkles, Square, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ASSISTANT_SUGGESTIONS,
  SAFETY_COPY,
  type AssistantMessageDto,
  type CitationDto,
  type ConversationDto,
} from '@pawpilot/shared';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';

/** Tiny, safe formatter: **bold**, _italic_, bullet/numbered lists and [D1 p2] citation links. */
function inline(text: string, cites: Map<string, CitationDto>, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|_[^_]+_|\[D\d{1,3}(?:\s*p\d{1,3})?\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={`${key}-${i++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('_')) out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    else {
      const ref = t.slice(1, -1).replace(/\s+/, ' ');
      const c = cites.get(ref);
      out.push(
        c ? (
          <Link
            key={`${key}-${i++}`}
            href={`/inbox/${c.documentId}`}
            title={`${c.title}${c.page ? `, page ${c.page}` : ''}`}
            className="mx-0.5 rounded bg-peach px-1.5 py-0.5 text-[13px] font-semibold text-primary-strong no-underline hover:underline"
          >
            {c.page ? `${c.title}, p${c.page}` : c.title}
          </Link>
        ) : (
          <span key={`${key}-${i++}`} className="text-muted">
            {t}
          </span>
        ),
      );
    }
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Formatted({ text, citations }: { text: string; citations: CitationDto[] }) {
  const cites = new Map(citations.map((c) => [c.ref, c]));
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const L = list.ordered ? 'ol' : 'ul';
    blocks.push(
      <L
        key={`l${blocks.length}`}
        className={`${list.ordered ? 'list-decimal' : 'list-disc'} flex flex-col gap-1 pl-5`}
      >
        {list.items.map((it, n) => (
          <li key={n}>{inline(it, cites, `li${blocks.length}-${n}`)}</li>
        ))}
      </L>,
    );
    list = null;
  };
  text.split('\n').forEach((line, n) => {
    const b = line.match(/^\s*[-*•]\s+(.*)$/);
    const o = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (b || o) {
      const ordered = Boolean(o);
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((b ?? o)![1]!);
      return;
    }
    flush();
    if (line.trim()) blocks.push(<p key={`p${n}`}>{inline(line, cites, `p${n}`)}</p>);
  });
  flush();
  return (
    <div className="flex flex-col gap-2 text-[15px] leading-6">
      {blocks.map((b, i) => (
        <Fragment key={i}>{b}</Fragment>
      ))}
    </div>
  );
}

type Pet = { id: string; name: string };

export function AssistantChat({
  conversations: initialConversations,
  current,
  initialMessages,
  pets,
  usage,
  ready,
}: {
  conversations: ConversationDto[];
  current: ConversationDto | null;
  initialMessages: AssistantMessageDto[];
  pets: Pet[];
  usage: { used: number; limit: number };
  ready: { configured: boolean; consent: boolean };
}) {
  const router = useRouter();
  const [conversations, setConversations] = useState(initialConversations);
  const [conv, setConv] = useState(current);
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState(usage.used);
  const [petId, setPetId] = useState<string>(
    current?.petId ?? (pets.length === 1 ? pets[0]!.id : ''),
  );
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages, streaming]);

  const canAsk = ready.configured && ready.consent && used < usage.limit;

  async function ensureConversation(): Promise<ConversationDto> {
    if (conv) return conv;
    const c = await apiFetch<ConversationDto>('/assistant/conversations', {
      body: { petId: petId || null },
    });
    setConv(c);
    setConversations((l) => [c, ...l]);
    window.history.replaceState(window.history.state, '', `/assistant?c=${c.id}`);
    return c;
  }

  async function ask(question: string) {
    const q = question.trim();
    if (!q || streaming !== null) return;
    setError(null);
    setDraft('');
    let c: ConversationDto;
    try {
      c = await ensureConversation();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t start a conversation.');
      return;
    }
    const ctl = new AbortController();
    abort.current = ctl;
    setStreaming('');
    try {
      const res = await fetch(`/api/v1/assistant/conversations/${c.id}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: q }),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        throw new ApiClientError(
          'INTERNAL',
          j?.error?.message ?? 'The assistant didn’t answer. Please try again.',
        );
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let text = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const data = block.split('\n').find((l) => l.startsWith('data: '));
          if (!data) continue;
          const evt = JSON.parse(data.slice(6));
          if (evt.type === 'meta') {
            setMessages((m) => [...m, evt.userMessage]);
            setUsed((u) => u + 1);
          } else if (evt.type === 'delta') {
            text += evt.text;
            setStreaming(text);
          } else if (evt.type === 'done') {
            setMessages((m) => [...m, evt.message]);
            setStreaming(null);
          } else if (evt.type === 'error') {
            setError(evt.message);
          }
        }
      }
      setConversations((l) =>
        l.map((x) =>
          x.id === c.id && x.title === 'New conversation' ? { ...x, title: q.slice(0, 60) } : x,
        ),
      );
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setError(e instanceof Error ? e.message : 'The assistant didn’t answer. Please try again.');
    } finally {
      setStreaming(null);
      abort.current = null;
    }
  }

  async function remove(id: string) {
    await apiFetch(`/assistant/conversations/${id}`, { method: 'DELETE' }).catch(() => {});
    setConversations((l) => l.filter((c) => c.id !== id));
    if (conv?.id === id) {
      setConv(null);
      setMessages([]);
      window.history.replaceState(window.history.state, '', '/assistant');
    }
    router.refresh();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside aria-label="Conversations" className="flex flex-col gap-2">
        <Button
          variant="secondary"
          icon={<MessageSquarePlus className="size-4" aria-hidden />}
          onClick={() => {
            setConv(null);
            setMessages([]);
            setError(null);
            window.history.replaceState(window.history.state, '', '/assistant');
          }}
        >
          New conversation
        </Button>
        <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto lg:max-h-none">
          {conversations.map((c) => (
            <li key={c.id} className="group flex items-center gap-1">
              <Link
                href={`/assistant?c=${c.id}`}
                aria-current={conv?.id === c.id ? 'page' : undefined}
                className={`min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-[15px] ${conv?.id === c.id ? 'bg-surface font-semibold text-ink shadow-card' : 'text-ink hover:bg-surface/70'}`}
              >
                {c.title}
              </Link>
              <button
                type="button"
                onClick={() => remove(c.id)}
                className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted"
              >
                <Trash2 className="size-4" aria-hidden />
                <span className="sr-only">Delete “{c.title}”</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section aria-label="Conversation" className="flex min-h-[60vh] flex-col gap-4">
        {!ready.configured && (
          <Alert tone="info" title="The assistant isn’t set up yet.">
            It turns on once PawPilot’s AI service is connected. Your documents are safe in the Care
            Inbox.
          </Alert>
        )}
        {ready.configured && !ready.consent && (
          <Alert tone="info" title="Turn on AI first">
            The assistant reads your documents with AI.{' '}
            <Link href="/settings/privacy" className="font-semibold underline">
              Turn on “Let AI read documents” in Privacy settings
            </Link>
            .
          </Alert>
        )}

        {messages.length === 0 && streaming === null && (
          <div className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-card">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-lg bg-peach text-primary-strong">
                <Sparkles className="size-5" aria-hidden />
              </span>
              <div>
                <h2 className="text-lg font-bold text-ink">Ask about your pet’s paperwork</h2>
                <p className="text-sm text-muted">
                  Answers come from your documents and records, with links to the source.
                </p>
              </div>
            </div>
            {!conv && pets.length > 1 && (
              <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
                About
                <select
                  value={petId}
                  onChange={(e) => setPetId(e.target.value)}
                  className="min-h-11 max-w-xs rounded-md border border-line bg-surface px-3 text-[15px] font-normal"
                >
                  <option value="">All my pets</option>
                  {pets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {ASSISTANT_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!canAsk}
                  onClick={() => ask(s)}
                  className="rounded-full border border-line bg-bg px-3.5 py-2 text-left text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <ol className="flex flex-col gap-4" aria-live="polite">
          {messages.map((m) => (
            <li key={m.id} className={m.role === 'user' ? 'self-end max-w-[85%]' : 'max-w-full'}>
              {m.role === 'user' ? (
                <p className="rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] text-bg">
                  {m.content}
                </p>
              ) : (
                <div className="rounded-2xl rounded-bl-md bg-surface px-4 py-3 shadow-card">
                  <Formatted text={m.content} citations={m.citations} />
                  {m.status !== 'complete' && (
                    <p className="mt-2 text-sm text-muted">
                      {m.status === 'stopped' ? 'Stopped.' : 'This answer didn’t finish.'}
                    </p>
                  )}
                </div>
              )}
            </li>
          ))}
          {streaming !== null && (
            <li className="max-w-full">
              <div className="rounded-2xl rounded-bl-md bg-surface px-4 py-3 shadow-card">
                {streaming ? (
                  <Formatted text={streaming} citations={[]} />
                ) : (
                  <p className="animate-pulse text-[15px] text-muted motion-reduce:animate-none">
                    Looking through your documents…
                  </p>
                )}
              </div>
            </li>
          )}
        </ol>
        <div ref={end} />

        {error && <Alert tone="danger">{error}</Alert>}

        <form
          className="sticky bottom-0 mt-auto flex flex-col gap-2 border-t border-line bg-bg/95 py-3 backdrop-blur"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
        >
          <label htmlFor="ask" className="sr-only">
            Your question
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id="ask"
              rows={2}
              value={draft}
              maxLength={2000}
              disabled={!canAsk}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void ask(draft);
                }
              }}
              placeholder={
                canAsk
                  ? 'Ask about invoices, vaccines, medications, visits…'
                  : 'The assistant isn’t available right now.'
              }
              className="min-h-12 flex-1 resize-none rounded-xl border border-line bg-surface px-4 py-3 text-[15px]"
            />
            {streaming !== null ? (
              <Button
                type="button"
                variant="secondary"
                icon={<Square className="size-4" aria-hidden />}
                onClick={() => abort.current?.abort()}
              >
                Stop
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={!canAsk || !draft.trim()}
                icon={<Send className="size-4" aria-hidden />}
              >
                Ask
              </Button>
            )}
          </div>
          <p className="text-xs text-muted">
            {used} of {usage.limit} questions used this month. {SAFETY_COPY.notVetAdvice}{' '}
            {SAFETY_COPY.emergency}
          </p>
        </form>
      </section>
    </div>
  );
}
