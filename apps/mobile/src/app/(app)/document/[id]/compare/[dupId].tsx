import { formatDateUS } from '@pawpilot/shared';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert as RNAlert, View } from 'react-native';
import { PageViewer } from '@/components/doc-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { docsApi } from '@/lib/documents';
import { useLoad } from '@/lib/pets';
import { useColors } from '@/theme';

const KIND: Record<string, string> = {
  exact_hash: 'The files are identical.',
  perceptual: 'The pictures look the same.',
  text_similar: 'The text is the same.',
  metadata: 'Same file name and size.',
};

export default function Compare() {
  const { id, dupId } = useLocalSearchParams<{ id: string; dupId: string }>();
  const c = useColors();
  const data = useLoad(async () => {
    const doc = await docsApi.get(id);
    const dup = doc.duplicates.find((x) => x.id === dupId);
    if (!dup) throw new Error('missing');
    return { doc, dup, other: await docsApi.get(dup.other.id) };
  }, [id, dupId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (data.error)
    return (
      <Screen edges="none">
        <Alert tone="danger" message="This comparison isn’t available any more." />
      </Screen>
    );
  if (!data.data)
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}
      >
        <ActivityIndicator color={c.primary} />
      </View>
    );
  const { doc, dup, other } = data.data;
  const resolve = async (resolution: 'kept_both' | 'removed_new' | 'removed_existing') => {
    setBusy(true);
    setError(null);
    try {
      await docsApi.resolveDuplicate(doc.id, dup.id, resolution);
      if (resolution === 'removed_new')
        router.replace({ pathname: '/document/[id]', params: { id: other.id } });
      else router.back();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  const confirmDelete = (which: 'removed_new' | 'removed_existing', title: string) =>
    RNAlert.alert(
      `Delete “${title}”?`,
      'The file and everything PawPilot read from it will be removed. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => resolve(which) },
      ],
    );
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Is this a duplicate?' }} />
      <Text>{KIND[dup.matchKind]} Nothing is deleted unless you choose.</Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      {[
        { label: 'New', d: doc },
        { label: 'Already in your inbox', d: other },
      ].map(({ label, d }) => (
        <Card key={d.id}>
          <Text variant="h3">
            {label}: {d.title}
          </Text>
          <Text variant="bodySm" tone="muted">
            Uploaded {formatDateUS(d.createdAt.slice(0, 10))} · {d.pageCount ?? 1} page(s)
          </Text>
          <PageViewer docId={d.id} title={d.title} pageCount={d.pageCount ?? 1} />
        </Card>
      ))}
      {doc.permissions.manage ? (
        <>
          <Button
            title="Keep both"
            variant="secondary"
            loading={busy}
            onPress={() => resolve('kept_both')}
          />
          <Button
            title="Delete the new one"
            variant="ghost"
            disabled={busy}
            onPress={() => confirmDelete('removed_new', doc.title)}
          />
          <Button
            title="Delete the older one"
            variant="ghost"
            disabled={busy}
            onPress={() => confirmDelete('removed_existing', other.title)}
          />
        </>
      ) : null}
    </Screen>
  );
}
