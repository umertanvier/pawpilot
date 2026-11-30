import type { QuestionListDto, VetQuestion } from '@pawpilot/shared';
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { moneyApi } from '@/lib/money';

/** Questions to ask the vet: suggested ones plus your own, with answers noted. */
export function VetQuestions({
  source,
}: {
  source: { type: 'estimate' | 'comparison'; id: string };
}) {
  const [list, setList] = useState<QuestionListDto | null>(null);
  const [draft, setDraft] = useState<VetQuestion[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (source.type === 'estimate'
      ? moneyApi.estimateQuestions(source.id)
      : moneyApi.comparisonQuestions(source.id)
    )
      .then((l) => {
        setList(l);
        setDraft(l.questions);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [source.type, source.id]);
  if (!list) return error ? <Alert tone="danger" message={error} /> : null;
  const dirty = JSON.stringify(list.questions) !== JSON.stringify(draft);
  const update = (id: string, patch: Partial<VetQuestion>) => {
    setSaved(false);
    setDraft((d) => d.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };
  return (
    <Card>
      <Text variant="h3">Questions to ask your vet</Text>
      <Text variant="bodySm" tone="muted">
        Neutral questions that help you understand the costs. Add your own and note the answers.
      </Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      {saved ? <Alert tone="success" message="Questions saved." /> : null}
      {draft.map((q, i) => (
        <View key={q.id} style={{ gap: 4, paddingVertical: 6 }}>
          <Text weight="semibold">
            {i + 1}. {q.text}
          </Text>
          {q.why ? (
            <Text variant="caption" tone="muted">
              Why it’s suggested: {q.why}
            </Text>
          ) : null}
          {list.canEdit ? (
            <>
              <Checkbox
                label="Answered"
                checked={q.answered}
                onChange={(v) => update(q.id, { answered: v })}
              />
              {q.answered ? (
                <TextField
                  label="What they said"
                  value={q.answerNote ?? ''}
                  onChangeText={(v) => update(q.id, { answerNote: v || null })}
                  multiline
                  maxLength={1000}
                />
              ) : null}
              <Button
                title={`Remove question ${i + 1}`}
                variant="ghost"
                onPress={() => setDraft((d) => d.filter((x) => x.id !== q.id))}
              />
            </>
          ) : q.answerNote ? (
            <Text variant="bodySm">Answer: {q.answerNote}</Text>
          ) : null}
        </View>
      ))}
      {list.canEdit ? (
        <>
          <TextField
            label="Add your own question"
            value={text}
            onChangeText={setText}
            maxLength={400}
          />
          <Button
            title="Add question"
            variant="secondary"
            onPress={() => {
              if (text.trim().length < 3) return;
              setDraft((d) => [
                ...d,
                {
                  id: `own${Date.now().toString(36)}`,
                  topic: 'custom',
                  text: text.trim(),
                  why: null,
                  source: 'owner',
                  answered: false,
                  answerNote: null,
                },
              ]);
              setText('');
              setSaved(false);
            }}
          />
          <Button
            title="Save questions"
            disabled={!dirty}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              try {
                const l = await moneyApi.saveQuestions(list.id, draft);
                setList(l);
                setDraft(l.questions);
                setSaved(true);
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      ) : null}
      <Button
        title="Share the list"
        variant="ghost"
        onPress={() =>
          void Share.share({
            message: `${list.title}\n\n${draft.map((q, i) => `${i + 1}. ${q.text}${q.answerNote ? `\n   ${q.answerNote}` : ''}`).join('\n')}`,
          })
        }
      />
    </Card>
  );
}
