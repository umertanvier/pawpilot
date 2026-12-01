import {
  PASSPORT_SECTIONS,
  PASSPORT_SECTION_LABEL,
  formatDateUS,
  type DocumentListItemDto,
  type PassportSection,
} from '@pawpilot/shared';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ReportView, SharePanel } from '@/components/report-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { docsApi } from '@/lib/documents';
import { downloadAndShare, reportsApi, type PassportFull } from '@/lib/reports';
import { PLANS } from '@pawpilot/shared';

/** Pet Health Passport: choose what's in it, print it, share a private link (Plus and Family). */
export default function PassportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const [p, setP] = useState<PassportFull | null>(null);
  const [docs, setDocs] = useState<DocumentListItemDto[]>([]);
  const [sections, setSections] = useState<PassportSection[]>([]);
  const [docIds, setDocIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const load = useCallback(async () => {
    try {
      const x = await reportsApi.passport(id);
      setP(x);
      setSections(x.sections);
      setDocIds(x.documentIds);
      setNotes(x.notes ?? '');
      setDocs(
        await docsApi
          .list({ petId: id, pageSize: 50, sort: 'document_date' })
          .then((r) => r.data)
          .catch(() => []),
      );
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  if (!p)
    return (
      <Screen edges="none">
        {msg ? <Alert tone={msg.tone} message={msg.text} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  const household = me?.households[0] ?? null;
  const plus = household ? PLANS[household.plan].features.downloadableReports : false;
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Health Passport' }} />
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
      {p.canEdit ? (
        <Card>
          <Text variant="h3">Choose what to include</Text>
          {PASSPORT_SECTIONS.map((s) => (
            <Checkbox
              key={s}
              label={PASSPORT_SECTION_LABEL[s]}
              checked={sections.includes(s)}
              onChange={(v) => setSections(v ? [...sections, s] : sections.filter((x) => x !== s))}
            />
          ))}
          {sections.includes('documents')
            ? docs.map((d) => (
                <Checkbox
                  key={d.id}
                  label={`${d.title}${d.documentDate ? ` (${formatDateUS(d.documentDate)})` : ''}`}
                  checked={docIds.includes(d.id)}
                  onChange={(v) =>
                    setDocIds(v ? [...docIds, d.id] : docIds.filter((x) => x !== d.id))
                  }
                />
              ))
            : null}
          <TextField
            label="Notes for the passport (optional)"
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={2000}
          />
          <Button
            title="Save passport"
            loading={busy === 'save'}
            onPress={async () => {
              setBusy('save');
              setMsg(null);
              try {
                await reportsApi.updatePassport(id, { sections, documentIds: docIds, notes });
                await load();
                setMsg({ tone: 'success', text: 'Passport saved.' });
              } catch (e) {
                setMsg({ tone: 'danger', text: errorMessage(e) });
              } finally {
                setBusy(null);
              }
            }}
          />
        </Card>
      ) : null}
      <ReportView content={p.content} />
      {plus ? (
        <>
          <Button
            title="Share the PDF"
            variant="secondary"
            loading={busy === 'pdf'}
            onPress={async () => {
              setBusy('pdf');
              try {
                await downloadAndShare(
                  `/pets/${id}/passport/file`,
                  `${p.petName}-health-passport.pdf`,
                  'Health Passport',
                );
              } catch (e) {
                setMsg({ tone: 'danger', text: errorMessage(e) });
              } finally {
                setBusy(null);
              }
            }}
          />
          {p.canShare ? (
            sharing ? (
              <SharePanel
                intro="A copy of the passport as it is right now. Later changes don’t show on existing links."
                create={(input) => reportsApi.sharePassport(id, input)}
                links={p.shareLinks}
                timezone={p.content.timezone ?? 'America/New_York'}
                downloadsLabel="Let them download the PDF and the chosen documents"
                shareMessage={(url) => `${p.petName}’s Health Passport: ${url}`}
                onChanged={() => void load()}
              />
            ) : (
              <Button title="Share a private link" onPress={() => setSharing(true)} />
            )
          ) : null}
        </>
      ) : (
        <Card>
          <Text weight="semibold">
            Downloading and sharing the passport is part of the Plus and Family plans.
          </Text>
          {household?.role === 'owner' ? (
            <Button title="See plans" variant="secondary" onPress={() => router.push('/plan')} />
          ) : null}
        </Card>
      )}
    </Screen>
  );
}
