'use client';
import { MessageCircleQuestion, Plus, Printer, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { QuestionListDto, VetQuestion } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { TextField } from '../ui/field';

/**
 * Questions to ask the vet about an estimate or a comparison. PawPilot suggests neutral,
 * information-seeking questions; the owner edits, adds their own, notes answers and prints.
 */
export function QuestionsEditor({
  source,
}: {
  source: { type: 'estimate' | 'comparison'; id: string };
}) {
  const [list, setList] = useState<QuestionListDto | null>(null);
  const [draft, setDraft] = useState<VetQuestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'refresh' | null>(null);
  const [newText, setNewText] = useState('');
  const path =
    source.type === 'estimate'
      ? `/vet-estimates/${source.id}/questions`
      : `/estimate-comparisons/${source.id}/questions`;

  useEffect(() => {
    apiFetch<QuestionListDto>(path)
      .then((l) => {
        setList(l);
        setDraft(l.questions);
      })
      .catch((e: Error) => setError(e.message));
  }, [path]);

  const dirty = list ? JSON.stringify(list.questions) !== JSON.stringify(draft) : false;
  const update = (id: string, patch: Partial<VetQuestion>) =>
    setDraft((d) => d.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  async function save() {
    if (!list) return;
    setBusy('save');
    setError(null);
    try {
      const l = await apiFetch<QuestionListDto>(`/question-lists/${list.id}`, {
        method: 'PUT',
        body: { questions: draft },
      });
      setList(l);
      setDraft(l.questions);
      setNotice('Questions saved.');
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t save the questions.');
    } finally {
      setBusy(null);
    }
  }
  async function refresh() {
    if (!list) return;
    setBusy('refresh');
    setError(null);
    try {
      if (dirty)
        await apiFetch(`/question-lists/${list.id}`, { method: 'PUT', body: { questions: draft } });
      const l = await apiFetch<QuestionListDto>(`/question-lists/${list.id}/refresh`, { body: {} });
      setList(l);
      setDraft(l.questions);
      setNotice('Suggestions updated. Your own questions and answers were kept.');
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t update the suggestions.');
    } finally {
      setBusy(null);
    }
  }
  function add(e: React.FormEvent) {
    e.preventDefault();
    if (newText.trim().length < 3) return;
    setDraft((d) => [
      ...d,
      {
        id: `own${Date.now().toString(36)}`,
        topic: 'custom',
        text: newText.trim(),
        why: null,
        source: 'owner',
        answered: false,
        answerNote: null,
      },
    ]);
    setNewText('');
  }

  return (
    <Card className="print:shadow-none">
      <CardHeader
        title="Questions to ask your vet"
        description="Neutral questions that help you understand the costs. Edit them, add your own, and note the answers."
        action={
          list?.canEdit && (
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => window.print()}
                icon={<Printer className="size-4" aria-hidden />}
              >
                Print
              </Button>
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'refresh'}
                onClick={refresh}
                icon={<RefreshCw className="size-4" aria-hidden />}
              >
                Update suggestions
              </Button>
            </div>
          )
        }
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {notice && (
        <div className="mb-3 print:hidden">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}
      {!list ? (
        !error && <p className="text-[15px] text-muted">Loading questions…</p>
      ) : (
        <>
          <ol className="flex flex-col gap-3">
            {draft.map((q, i) => (
              <li key={q.id} className="rounded-lg border border-line p-3">
                <div className="flex items-start gap-3">
                  <span className="tabular mt-2 w-6 shrink-0 text-sm font-semibold text-muted">
                    {i + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    {list.canEdit ? (
                      <label className="block">
                        <span className="sr-only">Question {i + 1}</span>
                        <textarea
                          value={q.text}
                          rows={1}
                          maxLength={400}
                          onChange={(e) => update(q.id, { text: e.target.value })}
                          className="w-full resize-y rounded-md border border-transparent bg-transparent px-2 py-1.5 text-[15px] font-semibold text-ink [field-sizing:content] hover:border-line focus:border-primary print:border-0"
                        />
                      </label>
                    ) : (
                      <p className="px-2 py-1.5 text-[15px] font-semibold">{q.text}</p>
                    )}
                    {q.why && (
                      <p className="px-2 text-sm text-muted print:hidden">
                        Why it’s suggested: {q.why}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-3 px-2">
                      <label className="inline-flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--pp-primary)]"
                          checked={q.answered}
                          disabled={!list.canEdit}
                          onChange={(e) => update(q.id, { answered: e.target.checked })}
                        />
                        Answered
                      </label>
                      {q.source === 'owner' && (
                        <span className="text-xs font-semibold text-muted">Your question</span>
                      )}
                    </div>
                    {(q.answered || q.answerNote) && (
                      <label className="mt-2 block px-2">
                        <span className="text-sm font-semibold">What they said</span>
                        <textarea
                          value={q.answerNote ?? ''}
                          rows={2}
                          maxLength={1000}
                          disabled={!list.canEdit}
                          onChange={(e) => update(q.id, { answerNote: e.target.value || null })}
                          className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-[15px]"
                        />
                      </label>
                    )}
                    {!q.answered && !q.answerNote && (
                      <div
                        className="hidden h-10 border-b border-dashed border-line print:block"
                        aria-hidden
                      />
                    )}
                  </div>
                  {list.canEdit && (
                    <button
                      type="button"
                      onClick={() => setDraft((d) => d.filter((x) => x.id !== q.id))}
                      className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-muted print:hidden"
                    >
                      <Trash2 className="size-4" aria-hidden />
                      <span className="sr-only">Remove question {i + 1}</span>
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {draft.length === 0 && (
            <p className="flex items-center gap-2 text-[15px] text-muted">
              <MessageCircleQuestion className="size-5" aria-hidden /> No questions. Add your own or
              update the suggestions.
            </p>
          )}
          {list.canEdit && (
            <div className="mt-4 flex flex-col gap-4 print:hidden">
              <form onSubmit={add} className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1 basis-64">
                  <TextField
                    label="Add your own question"
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    maxLength={400}
                  />
                </div>
                <Button
                  type="submit"
                  variant="secondary"
                  icon={<Plus className="size-4" aria-hidden />}
                >
                  Add
                </Button>
              </form>
              <div>
                <Button
                  onClick={save}
                  loading={busy === 'save'}
                  disabled={!dirty || draft.some((q) => q.text.trim().length < 3)}
                >
                  Save questions
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
