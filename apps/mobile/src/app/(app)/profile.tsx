import { updateProfileSchema } from '@pawpilot/shared';
import { z } from 'zod';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { TimezonePicker } from '@/components/timezone-picker';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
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
