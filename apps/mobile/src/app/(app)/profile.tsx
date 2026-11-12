import { updateProfileSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { TimezonePicker } from '@/components/timezone-picker';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { uploadPhoto, useAuthedImage } from '@/lib/pets';
import { useForm } from '@/lib/use-form';
import { radius, useColors } from '@/theme';

export default function Profile() {
  const { me, refreshMe } = useAuth();
  const c = useColors();
  const [saved, setSaved] = useState(false);
  const f = useForm({
    fullName: me?.fullName ?? '',
    displayName: me?.displayName ?? '',
    phone: me?.phone ?? '',
    timezone: me?.timezone ?? 'America/New_York',
    weightUnit: me?.weightUnit ?? 'lb',
    zipCode: me?.zipCode ?? '',
  });
  return (
    <Screen edges="none">
      <ProfilePhoto />
      <Card>
        {saved ? <Alert tone="success" message="Your profile was saved." /> : null}
        {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
        <TextField
          label="Full name"
          value={f.values.fullName}
          onChangeText={(t) => f.set('fullName', t)}
          error={f.errors.fullName}
          autoComplete="name"
        />
        <TextField
          label="What should we call you? (optional)"
          value={f.values.displayName}
          onChangeText={(t) => f.set('displayName', t)}
          error={f.errors.displayName}
        />
        <TextField
          label="Phone (optional)"
          value={f.values.phone}
          onChangeText={(t) => f.set('phone', t)}
          error={f.errors.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
          hint="Only shown on emergency cards you choose to share."
        />
        <TimezonePicker value={f.values.timezone} onChange={(tz) => f.set('timezone', tz)} />
        <View style={{ gap: 6 }}>
          <Text variant="bodySm" weight="semibold">
            Weight unit
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
            {(['lb', 'kg'] as const).map((u) => (
              <Pressable
                key={u}
                accessibilityRole="radio"
                accessibilityState={{ checked: f.values.weightUnit === u }}
                onPress={() => f.set('weightUnit', u)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: f.values.weightUnit === u ? c.primary : c.border,
                  backgroundColor: f.values.weightUnit === u ? c.tilePeach : c.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text weight="semibold">{u === 'lb' ? 'Pounds (lb)' : 'Kilograms (kg)'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <TextField
          label="ZIP code (optional)"
          value={f.values.zipCode}
          onChangeText={(t) => f.set('zipCode', t)}
          error={f.errors.zipCode}
          keyboardType="number-pad"
          maxLength={5}
          hint="Used only to find nearby financial assistance programs."
        />
        <Button
          title="Save profile"
          loading={f.pending}
          onPress={async () => {
            setSaved(false);
            const ok = await f.submit(profileInput, (input) =>
              api('/me', { method: 'PATCH', body: input }),
            );
            if (ok) {
              setSaved(true);
              await refreshMe();
            }
          }}
        />
      </Card>
    </Screen>
  );
}

/** Empty optional fields mean "remove it". */
const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const profileInput = z.preprocess((v) => {
  const o = v as Record<string, unknown>;
  return {
    ...o,
    displayName: blank(o.displayName),
    phone: blank(o.phone),
    zipCode: blank(o.zipCode),
  };
}, updateProfileSchema);

/** Your profile photo: take or choose one; the server removes location details. */
function ProfilePhoto() {
  const { me, refreshMe } = useAuth();
  const c = useColors();
  const source = useAuthedImage(me?.avatarUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!me) return null;
  const initials = (me.displayName || me.fullName || me.email)
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const pick = async (from: 'camera' | 'library') => {
    setError(null);
    const perm =
      from === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Access is off. You can turn it on in your phone’s Settings.');
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      exif: false,
    };
    const res =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    setBusy(true);
    try {
      await uploadPhoto('/api/v1/me/photo', asset.uri, asset.width, asset.height);
      await refreshMe();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ alignItems: 'center' }}>
      {source ? (
        <Image
          source={source}
          accessibilityLabel="Your profile photo"
          style={{ width: 96, height: 96, borderRadius: 48 }}
        />
      ) : (
        <View
          style={{
            width: 96,
            height: 96,
            borderRadius: 48,
            backgroundColor: c.tilePeach,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="h2" tone="primary">
            {initials}
          </Text>
        </View>
      )}
      {error ? <Alert tone="danger" message={error} /> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Button
          title="Take photo"
          variant="secondary"
          loading={busy}
          onPress={() => pick('camera')}
        />
        <Button
          title="Choose photo"
          variant="secondary"
          disabled={busy}
          onPress={() => pick('library')}
        />
        {me.avatarUrl ? (
          <Button
            title="Remove"
            variant="ghost"
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              await api('/me/photo', { method: 'DELETE' }).catch((e) => setError(errorMessage(e)));
              await refreshMe();
              setBusy(false);
            }}
          />
        ) : null}
      </View>
      <Text variant="caption" tone="muted">
        Location details are removed from photos when they’re saved.
      </Text>
    </Card>
  );
}
