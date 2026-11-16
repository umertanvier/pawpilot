import {
  INVITABLE_ROLES,
  PLANS,
  ROLE_DESCRIPTION,
  ROLE_LABELS,
  ROLE_TEMPLATES,
  inviteSchema,
  type InvitableRole,
  type InvitationDto,
  type PetDto,
} from '@pawpilot/shared';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { DateTimeField } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/lib/auth';
import { householdApi } from '@/lib/household';
import { petsApi, useLoad } from '@/lib/pets';
import { useForm } from '@/lib/use-form';
import { radius, useColors } from '@/theme';

const hoursFromNow = (n: number) =>
  new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + n * 3_600_000).toISOString();

export default function InviteScreen() {
  const c = useColors();
  const { me } = useAuth();
  const h = me!.households[0]!;
  const plan = PLANS[h.plan];
  const pets = useLoad(() => petsApi.list());
  const [petIds, setPetIds] = useState<string[] | null>(null); // null = all pets
  const [result, setResult] = useState<InvitationDto | null>(null);
  const f = useForm({
    email: '',
    role: 'family' as InvitableRole,
    sitterStartsAt: hoursFromNow(1),
    sitterExpiresAt: hoursFromNow(73),
    health: false,
    documents: false,
    message: '',
    expiresInDays: 7,
  });
  const allPets = (pets.data ?? []) as PetDto[];

  if (result)
    return (
      <Screen edges="none">
        <Stack.Screen options={{ title: 'Invitation sent' }} />
        <Alert
          tone="success"
          title={
            result.emailSent
              ? `Invitation sent to ${result.email}`
              : `Invitation created for ${result.email}`
          }
          message={
            result.emailSent
              ? 'You can also send them the link yourself. It works once, for that email, until it expires.'
              : 'Email isn’t set up here, so send them the link yourself. It works once, for that email, until it expires.'
          }
        />
        {result.link ? (
          <Button
            title="Share the link"
            onPress={() =>
              Share.share({
                message: `You're invited to help care for pets in ${h.name} on PawPilot: ${result.link}`,
              })
            }
          />
        ) : null}
        <Button title="Done" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Invite someone' }} />
      <Text tone="muted">
        They’ll get an email with a private link and can accept with a free PawPilot account using
        that same email.
      </Text>
      {f.formError ? (
        <Alert tone={f.formError.includes('plan') ? 'warning' : 'danger'} message={f.formError} />
      ) : null}
      <TextField
        label="Their email"
        value={f.values.email}
        onChangeText={(v) => f.set('email', v)}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={f.errors.email}
      />
      <View style={{ gap: 8 }}>
        <Text variant="bodySm" weight="semibold">
          Their role
        </Text>
        {INVITABLE_ROLES.map((r) => {
          const on = f.values.role === r;
          return (
            <Pressable
              key={r}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${ROLE_LABELS[r]}. ${ROLE_DESCRIPTION[r]}`}
              onPress={() => f.set('role', r)}
              style={{
                borderWidth: 1,
                borderColor: on ? c.primary : c.border,
                backgroundColor: on ? c.tilePeach : c.surface,
                borderRadius: radius.lg,
                padding: 12,
                gap: 2,
              }}
            >
              <Text weight="semibold">{ROLE_LABELS[r]}</Text>
              <Text variant="bodySm" tone="muted">
                {ROLE_DESCRIPTION[r]}
              </Text>
              {r === 'sitter' && !plan.features.sitterMode ? (
                <Text variant="bodySm" tone="danger" weight="semibold">
                  Sitter Mode is part of the Family plan.
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {allPets.length > 1 ? (
        <View style={{ gap: 4 }}>
          <Text variant="bodySm" weight="semibold">
            Which pets
          </Text>
          {allPets.map((p) => {
            const on = petIds === null || petIds.includes(p.id);
            return (
              <Checkbox
                key={p.id}
                label={p.name}
                checked={on}
                onChange={(v) =>
                  setPetIds((ids) => {
                    const cur = ids ?? allPets.map((x) => x.id);
                    return v ? [...cur, p.id] : cur.filter((x) => x !== p.id);
                  })
                }
              />
            );
          })}
        </View>
      ) : null}
      {f.values.role === 'sitter' ? (
        <View
          style={{ gap: 12, backgroundColor: c.surfaceMuted, borderRadius: radius.lg, padding: 12 }}
        >
          <Text variant="bodySm" tone="muted">
            The sitter sees the pets and their instructions only between these times. Access ends on
            its own; you can also end it early.
          </Text>
          <DateTimeField
            label="Access starts"
            value={f.values.sitterStartsAt}
            onChange={(v) => f.set('sitterStartsAt', v)}
            error={f.errors.sitterStartsAt}
          />
          <DateTimeField
            label="Access ends"
            value={f.values.sitterExpiresAt}
            onChange={(v) => f.set('sitterExpiresAt', v)}
            error={f.errors.sitterExpiresAt}
          />
          <Checkbox
            label="Let the sitter see medications and health details"
            checked={f.values.health}
            onChange={(v) => f.set('health', v)}
          />
          <Checkbox
            label="Let the sitter see documents"
            checked={f.values.documents}
            onChange={(v) => f.set('documents', v)}
          />
        </View>
      ) : null}
      <TextField
        label="A note for them (optional)"
        value={f.values.message}
        onChangeText={(v) => f.set('message', v)}
        multiline
        numberOfLines={3}
        style={{ minHeight: 80 }}
        error={f.errors.message}
      />
      <ChoiceChips
        label="Invitation expires in"
        options={[
          { value: '1', label: '1 day' },
          { value: '3', label: '3 days' },
          { value: '7', label: '7 days' },
          { value: '14', label: '14 days' },
        ]}
        value={String(f.values.expiresInDays)}
        onChange={(v) => f.set('expiresInDays', Number(v))}
      />
      <Button
        title="Send invitation"
        loading={f.pending}
        onPress={async () => {
          const v = f.values;
          const scope = petIds && petIds.length !== allPets.length ? petIds : null;
          const r = await f.submit(inviteSchema, (input) =>
            householdApi.invite(h.id, {
              ...input,
              petScope: scope
                ? scope.map((petId) => ({ petId, permissions: ROLE_TEMPLATES[input.role] }))
                : undefined,
              sitterStartsAt: input.role === 'sitter' ? input.sitterStartsAt : undefined,
              sitterExpiresAt: input.role === 'sitter' ? input.sitterExpiresAt : undefined,
              visibleSections: { health: v.health, documents: v.documents },
            }),
          );
          if (r) setResult(r);
        }}
      />
    </Screen>
  );
}
