import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { MAX_SCAN_PAGES } from '@pawpilot/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { uploadScan } from '@/lib/documents';
import { radius, useColors } from '@/theme';

type Page = { uri: string; width: number; height: number };

/** Photograph each page of a paper document; PawPilot turns them into one PDF. */
export default function Scan() {
  const c = useColors();
  const { petId, readNow } = useLocalSearchParams<{ petId: string; readNow?: string }>();
  const [pages, setPages] = useState<Page[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function addPage() {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted)
      return setError('Camera access is off. You can turn it on in your phone’s Settings.');
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
    });
    const a = r.canceled ? null : r.assets[0];
    if (a) setPages((p) => [...p, { uri: a.uri, width: a.width, height: a.height }]);
  }

  async function finish() {
    setError(null);
    setProgress(0);
    try {
      const r = await uploadScan(pages, petId, readNow === '1', setProgress);
      router.replace({ pathname: '/document/[id]', params: { id: r.document.id } });
    } catch (e) {
      setError(errorMessage(e));
      setProgress(null);
    }
  }

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Scan pages' }} />
      <Text tone="muted">
        Lay the paper flat in good light and photograph each page in order. Location details are
        removed.
      </Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {pages.map((p, i) => (
          <View key={p.uri} style={{ width: 96, gap: 4 }}>
            <Image
              source={{ uri: p.uri }}
              style={{
                width: 96,
                height: 128,
                borderRadius: radius.sm,
                backgroundColor: c.surfaceMuted,
              }}
              contentFit="cover"
              accessibilityLabel={`Page ${i + 1}`}
            />
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text variant="caption">Page {i + 1}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove page ${i + 1}`}
                hitSlop={10}
                onPress={() => setPages((l) => l.filter((_, j) => j !== i))}
                disabled={progress !== null}
              >
                <Trash2 size={16} color={c.textMuted} />
              </Pressable>
            </View>
          </View>
        ))}
      </View>
      <Button
        title={pages.length ? 'Add another page' : 'Take the first page'}
        variant={pages.length ? 'secondary' : 'primary'}
        disabled={progress !== null || pages.length >= MAX_SCAN_PAGES}
        onPress={addPage}
      />
      {pages.length > 0 ? (
        <Button
          title={
            progress !== null
              ? `Uploading… ${Math.round(progress * 100)}%`
              : `Save ${pages.length} page${pages.length === 1 ? '' : 's'}`
          }
          loading={progress !== null}
          onPress={finish}
        />
      ) : null}
    </Screen>
  );
}
