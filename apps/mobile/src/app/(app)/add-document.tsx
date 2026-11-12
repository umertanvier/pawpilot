import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Camera, FileUp, Images } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { docsApi, uploadFile, type UploadResult } from '@/lib/documents';
import { petsApi, useLoad } from '@/lib/pets';
import { radius, useColors } from '@/theme';

type Item = {
  id: string;
  name: string;
  state: 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
  result?: UploadResult;
};

/** Add documents: scan with the camera, pick files (PDF/JPG/PNG), or pick photos. */
export default function AddDocument() {
  const c = useColors();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ petId?: string }>();
  const pets = useLoad(async () =>
    (await petsApi.list()).filter((p) => p.permissions.manageDocuments),
  );
  const usage = useLoad(() => docsApi.usage());
  const [petId, setPetId] = useState<string | null>(params.petId ?? null);
  const [readNow, setReadNow] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const chosenPet = petId ?? pets.data?.[0]?.id ?? null;
  const consent = me?.privacy.aiProcessingConsent ?? false;
  const readsLeft = usage.data ? usage.data.extractions.limit - usage.data.extractions.used : 0;
  const aiOk = consent && readsLeft > 0;
  const busy = items.some((i) => i.state === 'uploading');

  async function run(
    files: { uri: string; name: string; mimeType?: string | null; size?: number | null }[],
  ) {
    if (!chosenPet) return;
    for (const f of files) {
      const id = `${Date.now()}-${Math.random()}`;
      setItems((l) => [...l, { id, name: f.name, state: 'uploading', progress: 0 }]);
      const update = (patch: Partial<Item>) =>
        setItems((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      try {
        const result = await uploadFile(f, chosenPet, readNow && aiOk, (p) =>
          update({ progress: p }),
        );
        update({ state: 'done', progress: 1, result });
      } catch (e) {
        update({ state: 'error', error: errorMessage(e) });
      }
    }
  }

  async function pickFiles() {
    const r = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png'],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (r.canceled) return;
    await run(
      r.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size })),
    );
  }

  async function pickPhotos() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setItems((l) => [
        ...l,
        {
          id: `perm-${Date.now()}`,
          name: 'Photos',
          state: 'error',
          progress: 0,
          error: 'Photo access is off. You can turn it on in your phone’s Settings.',
        },
      ]);
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 1,
      exif: false,
    });
    if (r.canceled) return;
    // Convert to JPEG (handles iPhone HEIC photos) and shrink before sending.
    const files = [];
    for (const [i, a] of r.assets.entries()) {
      const ctx = ImageManipulator.manipulate(a.uri);
      if (Math.max(a.width, a.height) > 3000)
        ctx.resize(a.width >= a.height ? { width: 3000 } : { height: 3000 });
      const saved = await (
        await ctx.renderAsync()
      ).saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
      files.push({
        uri: saved.uri,
        name: a.fileName?.replace(/\.\w+$/, '.jpg') ?? `photo-${i + 1}.jpg`,
        mimeType: 'image/jpeg',
        size: null,
      });
    }
    await run(files);
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: 'Add documents' }} />
      <View style={{ padding: 16, gap: 16 }}>
        {pets.data && pets.data.length === 0 ? (
          <Alert tone="info" message="Add a pet first — every document is filed under a pet." />
        ) : null}
        {pets.data && pets.data.length > 1 ? (
          <ChoiceChips
            label="Which pet is this for?"
            value={chosenPet ?? ''}
            onChange={setPetId}
            options={pets.data.map((p) => ({ value: p.id, label: p.name }))}
          />
        ) : pets.data?.[0] ? (
          <Text>
            Filed under <Text weight="bold">{pets.data[0].name}</Text>
          </Text>
        ) : null}
        <Card>
          <Checkbox
            checked={readNow && aiOk}
            onChange={setReadNow}
            label="Read with AI after uploading"
          />
          <Text variant="bodySm" tone="muted">
            {!consent
              ? 'Turn on “Let AI read documents” in Settings → Privacy first. Documents are still saved.'
              : readsLeft <= 0
                ? 'You’ve used this month’s AI reads. Documents are still saved.'
                : `PawPilot reads it and shows you what it found to check. ${readsLeft} read${readsLeft === 1 ? '' : 's'} left this month.`}
          </Text>
        </Card>
        <Button
          title="Scan pages with camera"
          disabled={!chosenPet || busy}
          onPress={() =>
            router.push({
              pathname: '/scan',
              params: { petId: chosenPet!, readNow: readNow && aiOk ? '1' : '0' },
            })
          }
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button
              title="Choose files"
              variant="secondary"
              disabled={!chosenPet || busy}
              onPress={pickFiles}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Choose photos"
              variant="secondary"
              disabled={!chosenPet || busy}
              onPress={pickPhotos}
            />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 16, justifyContent: 'center', opacity: 0.6 }}>
          <Camera size={18} color={c.textMuted} />
          <FileUp size={18} color={c.textMuted} />
          <Images size={18} color={c.textMuted} />
        </View>
        {items.map((it) => (
          <View
            key={it.id}
            style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 12, gap: 6 }}
          >
            <Text weight="semibold" numberOfLines={1}>
              {it.name}
            </Text>
            {it.state === 'uploading' ? (
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: Math.round(it.progress * 100) }}
                style={{
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: c.surfaceMuted,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    height: 8,
                    width: `${Math.round(it.progress * 100)}%`,
                    backgroundColor: c.primary,
                  }}
                />
              </View>
            ) : null}
            {it.state === 'error' ? (
              <Text tone="danger" variant="bodySm">
                {it.error}
              </Text>
            ) : null}
            {it.state === 'done' && it.result ? (
              <>
                <Text variant="bodySm" tone="muted">
                  {it.result.readStarted
                    ? 'Saved — reading with AI…'
                    : (it.result.readMessage ?? 'Saved.')}
                </Text>
                {it.result.document.duplicates.length ? (
                  <Text variant="bodySm" weight="semibold" style={{ color: c.warning }}>
                    This looks like a file you already have.
                  </Text>
                ) : null}
                <Button
                  title="Open"
                  variant="ghost"
                  onPress={() =>
                    router.replace({
                      pathname: '/document/[id]',
                      params: { id: it.result!.document.id },
                    })
                  }
                />
              </>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}
