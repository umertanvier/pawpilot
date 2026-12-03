import { PREP_SECTIONS, PREP_SECTION_LABEL, type PrepSection } from '@pawpilot/shared';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Alert as RNAlert, View } from 'react-native';
import { ReportView, SharePanel } from '@/components/report-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { downloadAndShare, reportsApi, type PrepFull } from '@/lib/reports';

/** One Vet Visit Prep summary: notes, questions, sections, preview, PDF and a link for the clinic. */
export default function PrepScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<PrepFull | null>(null);
  const [obs, setObs] = useState('');
  const [questions, setQuestions] = useState<{ id: string; text: string }[]>([]);
  const [newQ, setNewQ] = useState('');
  const [sections, setSections] = useState<PrepFull['sections'] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const load = useCallback(async () => {
    try {
      const x = await reportsApi.prep(id);
      setP(x);
      setObs(x.observations ?? '');
      setQuestions(x.questions);
      setSections(x.sections);
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  if (!p || !sections)
    return (
      <Screen edges="none">
        {msg ? <Alert tone={msg.tone} message={msg.text} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  const toggle = (k: PrepSection, v: boolean) =>
    setSections({ ...sections, [k]: { ...sections[k], included: v } });
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: p.title }} />
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
      {p.canEdit ? (
        <>
          <Card>
            <TextField
              label="What I’ve noticed"
              value={obs}
              onChangeText={setObs}
              multiline
              maxLength={4000}
              hint="Symptoms, changes, when they started."
            />
            <Text weight="semibold">Questions for the vet</Text>
            {questions.map((q) => (
              <View key={q.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1 }}>• {q.text}</Text>
                <Button
                  title="Remove"
                  variant="ghost"
                  onPress={() => setQuestions(questions.filter((x) => x.id !== q.id))}
                />
              </View>
            ))}
            <TextField label="Add a question" value={newQ} onChangeText={setNewQ} maxLength={400} />
            <Button
              title="Add question"
              variant="secondary"
              disabled={newQ.trim().length < 2 || questions.length >= 40}
              onPress={() => {
                setQuestions([
                  ...questions,
                  { id: Math.random().toString(36).slice(2, 10), text: newQ.trim() },
                ]);
                setNewQ('');
              }}
            />
          </Card>
          <Card>
            <Text variant="h3">Sections</Text>
            <Text variant="bodySm" tone="muted">
              Untick a section to leave it out, or tap a line to remove it (tap again to put it
              back).
            </Text>
            {PREP_SECTIONS.filter((k) => k !== 'observations' && k !== 'questions').map((k) => {
              const items = k === 'documents' ? [] : (p.candidates[k] ?? []);
              const removed = sections[k].removed;
              return (
                <View key={k} style={{ gap: 4 }}>
                  <Checkbox
                    label={PREP_SECTION_LABEL[k]}
                    checked={sections[k].included}
                    onChange={(v) => toggle(k, v)}
                  />
                  {sections[k].included
                    ? items.map((it) => {
                        const off = removed.includes(it);
                        return (
                          <Pressable
                            key={it}
                            accessibilityRole="button"
                            accessibilityLabel={`${off ? 'Put back' : 'Remove'}: ${it}`}
                            onPress={() =>
                              setSections({
                                ...sections,
                                [k]: {
                                  ...sections[k],
                                  removed: off ? removed.filter((x) => x !== it) : [...removed, it],
                                },
                              })
                            }
                            style={{
                              marginLeft: 36,
                              paddingVertical: 6,
                              flexDirection: 'row',
                              gap: 8,
                            }}
                          >
                            <Text
                              variant="bodySm"
                              tone={off ? 'muted' : 'default'}
                              style={[
                                { flex: 1 },
                                off ? { textDecorationLine: 'line-through' } : null,
                              ]}
                            >
                              {it}
                            </Text>
                            <Text variant="bodySm" weight="semibold" tone="primary">
                              {off ? 'Put back' : 'Remove'}
                            </Text>
                          </Pressable>
                        );
                      })
                    : null}
                </View>
              );
            })}
          </Card>
          <Button
            title="Save and update preview"
            loading={busy === 'save'}
            onPress={async () => {
              setBusy('save');
              setMsg(null);
              try {
                await reportsApi.updatePrep(id, { observations: obs, questions, sections });
                await load();
                setMsg({ tone: 'success', text: 'Saved. The preview is up to date.' });
              } catch (e) {
                setMsg({ tone: 'danger', text: errorMessage(e) });
              } finally {
                setBusy(null);
              }
            }}
          />
        </>
      ) : null}
      <ReportView content={p.content} />
      <Button
        title="Share the PDF"
        variant="secondary"
        loading={busy === 'pdf'}
        onPress={async () => {
          setBusy('pdf');
          try {
            await downloadAndShare(
              `/vet-visit-preps/${id}/file`,
              `${p.title}.pdf`.replace(/[^\w .-]+/g, ''),
              'Vet visit summary',
            );
          } catch (e) {
            setMsg({ tone: 'danger', text: errorMessage(e) });
          } finally {
            setBusy(null);
          }
        }}
      />
      {p.canEdit ? (
        sharing ? (
          <SharePanel
            intro="Send the clinic a private link to a copy of this summary (save first if you changed it)."
            create={(input) => reportsApi.sharePrep(id, input)}
            links={p.shareLinks}
            timezone={p.content.timezone ?? 'America/New_York'}
            downloadsLabel="Let them download the PDF and the chosen documents"
            shareMessage={(url) => `${p.petName} — visit summary: ${url}`}
            onChanged={() => void load()}
          />
        ) : (
          <Button title="Send to the clinic" onPress={() => setSharing(true)} />
        )
      ) : null}
      {p.canEdit ? (
        <Button
          title="Delete summary"
          variant="ghost"
          onPress={() =>
            RNAlert.alert('Delete this summary?', 'Its share links stop working too.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  try {
                    await reportsApi.deletePrep(id);
                    router.back();
                  } catch (e) {
                    setMsg({ tone: 'danger', text: errorMessage(e) });
                  }
                },
              },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
