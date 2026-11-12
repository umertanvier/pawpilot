import { Stack, router } from 'expo-router';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/pets';
import { radius, useColors } from '@/theme';

type Entry = {
  id: string;
  action: string;
  actor: string;
  documentId: string | null;
  documentTitle: string | null;
  createdAt: string;
};

/** Upload history: who added, read, changed or deleted documents, and when. */
export default function DocumentHistory() {
  const c = useColors();
  const { me } = useAuth();
  const h = useLoad(() =>
    api<{ data: Entry[] }>('/documents/history?limit=100').then((r) => r.data),
  );
  const fmt = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: me?.timezone ?? 'America/New_York',
  });
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Upload history' }} />
      {h.error ? <Alert tone="danger" message={h.error} /> : null}
      {!h.data && !h.error ? <ActivityIndicator color={c.primary} /> : null}
      {h.data && !h.data.length ? (
        <Text tone="muted">Uploads and changes to documents will be listed here.</Text>
      ) : null}
      {h.data?.map((e) => (
        <Pressable
          key={e.id}
          disabled={!e.documentId}
          onPress={() =>
            e.documentId &&
            router.push({ pathname: '/document/[id]', params: { id: e.documentId } })
          }
          style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 12, gap: 2 }}
        >
          <Text weight="semibold">
            {e.action}: {e.documentTitle ?? 'a document'}
          </Text>
          <Text variant="bodySm" tone="muted">
            by {e.actor} · {fmt.format(new Date(e.createdAt))}
          </Text>
        </Pressable>
      ))}
      <View />
    </Screen>
  );
}
