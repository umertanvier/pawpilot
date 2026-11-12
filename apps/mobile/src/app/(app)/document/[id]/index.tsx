import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  SAFETY_COPY,
  formatDateUS,
  type DocumentDto,
} from '@pawpilot/shared';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert as RNAlert, View } from 'react-native';
import { PageViewer, StatusChip } from '@/components/doc-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { TagField } from '@/components/ui/tag-field';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { docsApi, shareOriginal } from '@/lib/documents';
import { petsApi, useLoad } from '@/lib/pets';
import { useColors } from '@/theme';

const KIND: Record<string, string> = {
  document_facts: 'Document details',
  clinic: 'Clinic',
  weight: 'Weight',
  medication: 'Medication',
  vaccination: 'Vaccination',
  treatment: 'Treatment',
  line_item: 'Invoice item',
  invoice_totals: 'Invoice totals',
  follow_up: 'Follow-up',
  insurance: 'Insurance',
  lab_result: 'Lab result',
  condition: 'Condition',
};

export default function DocumentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const doc = useLoad(() => docsApi.get(id), [id]);
  const pets = useLoad(() => petsApi.list());
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [tags, setTags] = useState<string[] | null>(null);
  const reload = doc.reload;
  useFocusEffect(useCallback(() => void reload(), [reload]));
  const d = doc.data;
  const active = d?.status === 'queued' || d?.status === 'processing';
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void reload(), 2500);
    return () => clearInterval(t);
  }, [active, reload]);

  if (doc.error)
    return (
      <Screen edges="none">
        <Alert tone="danger" title="Couldn’t open this document" message={doc.error} />
      </Screen>
    );
  if (!d)
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}
      >
        <ActivityIndicator color={c.primary} />
      </View>
    );
  const m = d.permissions.manage;

  const act = async (key: string, fn: () => Promise<DocumentDto | unknown>, ok?: string) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'id' in r) doc.setData(r as DocumentDto);
      else await reload();
      if (ok) setMsg({ tone: 'success', text: ok });
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };
  const openDup = d.duplicates.find((x) => !x.resolution);

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: d.title }} />
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
      <View style={{ gap: 6 }}>
        <StatusChip status={d.status} />
        <Text variant="h2">{d.title}</Text>
        <Text variant="bodySm" tone="muted">
          {d.petName} · {d.pageCount ?? 1} page{(d.pageCount ?? 1) === 1 ? '' : 's'} · uploaded{' '}
          {formatDateUS(d.createdAt.slice(0, 10))}
          {d.uploadedBy ? ` by ${d.uploadedBy}` : ''}
        </Text>
      </View>
      {openDup ? (
        <Card>
          <Text weight="semibold" style={{ color: c.warning }}>
            This may be a duplicate of “{openDup.other.title}”.
          </Text>
          <Button
            title="Compare"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/document/[id]/compare/[dupId]',
                params: { id: d.id, dupId: openDup.id },
              })
            }
          />
        </Card>
      ) : null}

      <Card>
        <Text variant="h3">AI reading</Text>
        {d.status === 'queued' ? (
          <Text>{d.statusReason ?? 'Waiting to be read. This usually takes under a minute.'}</Text>
        ) : null}
        {d.status === 'processing' ? (
          <Text>Reading your document… You can leave this screen.</Text>
        ) : null}
        {active && m ? (
          <Button
            title="Stop reading"
            variant="secondary"
            loading={busy === 'cancel'}
            onPress={() => act('cancel', () => docsApi.cancel(d.id), 'Reading stopped.')}
          />
        ) : null}
        {d.status === 'failed' ? (
          <Alert tone="danger" message={d.statusReason ?? 'This document couldn’t be read.'} />
        ) : null}
        {d.status === 'review_required' && d.extraction ? (
          <>
            <Text>{d.extraction.summary ?? 'PawPilot read this document.'}</Text>
            <Text variant="bodySm" tone="muted">
              {SAFETY_COPY.aiUnconfirmed}
            </Text>
            {m ? (
              <Button
                title="Review what PawPilot found"
                onPress={() =>
                  router.push({ pathname: '/document/[id]/review', params: { id: d.id } })
                }
              />
            ) : null}
          </>
        ) : null}
        {d.status === 'confirmed' ? (
          <>
            <Text>You reviewed and confirmed this document.</Text>
            {m && d.extraction ? (
              <Button
                title="Review again"
                variant="ghost"
                loading={busy === 'reopen'}
                onPress={() => act('reopen', () => docsApi.reopen(d.id))}
              />
            ) : null}
          </>
        ) : null}
        {m &&
        ['uploaded', 'cancelled', 'failed', 'review_required', 'confirmed'].includes(d.status) ? (
          d.ai.canRead ? (
            <Button
              title={
                d.status === 'failed'
                  ? 'Try again'
                  : d.status === 'uploaded' || d.status === 'cancelled'
                    ? 'Read with AI'
                    : 'Read again with AI'
              }
              variant={
                d.status === 'uploaded' || d.status === 'cancelled' ? 'primary' : 'secondary'
              }
              loading={busy === 'read'}
              onPress={() => act('read', () => docsApi.read(d.id))}
            />
          ) : d.ai.reasonUnavailable ? (
            <Text variant="bodySm" tone="muted">
              {d.ai.reasonUnavailable}
            </Text>
          ) : null
        ) : null}
      </Card>

      <PageViewer docId={d.id} title={d.title} pageCount={d.pageCount ?? 1} />
      <Button
        title="Save or share the original"
        variant="ghost"
        loading={busy === 'share'}
        onPress={() => act('share', () => shareOriginal(d.id, d.title))}
      />

      <Card>
        <Text variant="h3">Details</Text>
        {m ? (
          <>
            <TextField
              label="Document name"
              value={title ?? d.title}
              onChangeText={setTitle}
              maxLength={200}
            />
            {title !== null && title.trim() && title !== d.title ? (
              <Button
                title="Save name"
                variant="secondary"
                loading={busy === 'title'}
                onPress={() =>
                  act('title', () => docsApi.update(d.id, { title }), 'Renamed.').then(() =>
                    setTitle(null),
                  )
                }
              />
            ) : null}
            {pets.data && pets.data.filter((p) => p.permissions.manageDocuments).length > 1 ? (
              <ChoiceChips
                label="Pet"
                value={d.petId}
                onChange={(petId) => act('pet', () => docsApi.update(d.id, { petId }), 'Moved.')}
                options={pets.data
                  .filter((p) => p.permissions.manageDocuments)
                  .map((p) => ({ value: p.id, label: p.name }))}
              />
            ) : null}
            <ChoiceChips
              label={d.documentType && !d.typeConfirmed ? 'Type (suggested by AI)' : 'Type'}
              value={d.documentType ?? 'other'}
              onChange={(documentType) => act('type', () => docsApi.update(d.id, { documentType }))}
              options={DOCUMENT_TYPES.map((t) => ({ value: t, label: DOCUMENT_TYPE_LABEL[t] }))}
            />
            <TagField label="Labels" value={tags ?? d.categoryTags} onChange={setTags} />
            {tags && JSON.stringify(tags) !== JSON.stringify(d.categoryTags) ? (
              <Button
                title="Save labels"
                variant="secondary"
                loading={busy === 'tags'}
                onPress={() =>
                  act('tags', () => docsApi.update(d.id, { categoryTags: tags }), 'Saved.').then(
                    () => setTags(null),
                  )
                }
              />
            ) : null}
          </>
        ) : (
          <Text>{d.documentType ? DOCUMENT_TYPE_LABEL[d.documentType] : 'Type not set'}</Text>
        )}
        {d.documentDate ? (
          <Text tone="muted">Document date: {formatDateUS(d.documentDate)}</Text>
        ) : null}
      </Card>

      {d.confirmedItems.filter((i) => i.status !== 'dismissed').length ? (
        <Card>
          <Text variant="h3">What you confirmed</Text>
          {d.confirmedItems
            .filter((i) => i.status !== 'dismissed')
            .map((i) => (
              <View key={i.id} style={{ gap: 2 }}>
                <Text weight="semibold">{KIND[i.kind] ?? i.kind}</Text>
                <Text variant="bodySm">
                  {Object.entries(i.data)
                    .filter(
                      ([k, v]) =>
                        !['list', 'index', 'documentType'].includes(k) &&
                        typeof v === 'object' &&
                        v &&
                        'value' in v,
                    )
                    .map(([, v]) => (v as { value: string }).value)
                    .join(' · ')}
                </Text>
                <Text variant="caption" tone="muted">
                  {i.status === 'applied'
                    ? i.kind === 'weight'
                      ? 'Added to weight history'
                      : i.kind === 'clinic'
                        ? 'Saved to Vets and contacts'
                        : 'Saved on this document'
                    : 'Saved — will be offered when its section arrives'}
                </Text>
              </View>
            ))}
        </Card>
      ) : null}

      {m ? (
        <Card>
          {d.archivedAt ? (
            <Button
              title="Restore"
              variant="secondary"
              loading={busy === 'archive'}
              onPress={() =>
                act('archive', () => docsApi.unarchive(d.id), 'Restored to your inbox.')
              }
            />
          ) : (
            <Button
              title="Archive"
              variant="secondary"
              loading={busy === 'archive'}
              onPress={() => act('archive', () => docsApi.archive(d.id), 'Archived.')}
            />
          )}
          <Button
            title="Delete permanently"
            variant="ghost"
            onPress={() =>
              RNAlert.alert(
                `Delete “${d.title}”?`,
                'This removes the file and everything PawPilot read from it. Details you already confirmed stay where they were saved. This can’t be undone.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () =>
                      act('delete', async () => {
                        await docsApi.remove(d.id);
                        router.back();
                      }),
                  },
                ],
              )
            }
          />
        </Card>
      ) : null}
    </Screen>
  );
}
