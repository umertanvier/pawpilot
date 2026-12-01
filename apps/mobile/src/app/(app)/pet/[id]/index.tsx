import {
  NEUTER_LABEL,
  SAFETY_COPY,
  SPECIES_LABEL,
  convertWeight,
  formatAge,
  formatDateUS,
  formatWeight,
  todayIn,
  weightInputSchema,
  type ContactDto,
} from '@pawpilot/shared';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Phone, Trash2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert as RNAlert, Linking, Modal, Pressable, View } from 'react-native';
import { PetAvatar } from '@/components/pet-avatar';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { petsApi, uploadPetPhoto, useLoad } from '@/lib/pets';
import { docsApi } from '@/lib/documents';
import { DocRow } from '@/components/doc-ui';
import { useForm } from '@/lib/use-form';
import { radius, useColors } from '@/theme';

function Row({ label, value }: { label: string; value?: string | null }) {
  const c = useColors();
  if (!value) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 12,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
      }}
    >
      <Text tone="muted" style={{ width: '40%' }}>
        {label}
      </Text>
      <Text weight="medium" style={{ flex: 1 }}>
        {value}
      </Text>
    </View>
  );
}

function Vet({ title, vet }: { title: string; vet: ContactDto | null }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.surfaceMuted, borderRadius: radius.lg, padding: 14, gap: 4 }}>
      <Text variant="bodySm" tone="muted">
        {title}
      </Text>
      {vet ? (
        <>
          <Text weight="semibold">{vet.name}</Text>
          {vet.phone ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`Call ${vet.name}`}
              onPress={() => Linking.openURL(`tel:${vet.phone!.replace(/[^\d+]/g, '')}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 }}
            >
              <Phone size={16} color={c.primaryStrong} />
              <Text tone="primary" weight="semibold">
                {vet.phone}
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <Text tone="muted">Not set</Text>
      )}
    </View>
  );
}

export default function PetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const c = useColors();
  const pet = useLoad(() => petsApi.get(id), [id]);
  const weights = useLoad(
    async () => (pet.data?.permissions.viewHealth ? petsApi.weights(id) : []),
    [id, pet.data?.permissions.viewHealth],
  );
  const docs = useLoad(
    async () =>
      pet.data?.permissions.viewDocuments
        ? docsApi.list({ petId: id, pageSize: 5, sort: 'document_date' })
        : null,
    [id, pet.data?.permissions.viewDocuments],
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [typed, setTyped] = useState('');
  useFocusEffect(
    useCallback(() => {
      void pet.reload();
      void docs.reload();
    }, [pet.reload, docs.reload]),
  );
  const unit = me?.weightUnit ?? 'lb';
  const today = todayIn(me?.timezone ?? 'America/New_York');
  const wf = useForm({ measuredOn: today as string | null, weight: '' });

  if (pet.error)
    return (
      <Screen edges="none">
        <Alert tone="danger" title="Couldn’t open this pet" message={pet.error} />
      </Screen>
    );
  if (!pet.data)
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}
      >
        <ActivityIndicator color={c.primary} />
      </View>
    );
  const p = pet.data;
  const age = formatAge(p, today);

  const run = async (key: string, fn: () => Promise<unknown>, success?: string) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      if (success) setMsg({ tone: 'success', text: success });
      await pet.reload();
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const pickPhoto = async (source: 'camera' | 'library') => {
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setMsg({
        tone: 'danger',
        text:
          source === 'camera'
            ? 'Camera access is off. You can turn it on in your phone’s Settings.'
            : 'Photo access is off. You can turn it on in your phone’s Settings.',
      });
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
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    await run(
      'photo',
      () => uploadPetPhoto(p.id, asset.uri, asset.width, asset.height),
      'Photo saved.',
    );
  };

  return (
    <Screen edges="none">
      <Stack.Screen
        options={{
          title: p.name,
          headerRight: p.permissions.editRecords
            ? () => (
                <Button
                  title="Edit"
                  variant="ghost"
                  onPress={() => router.push({ pathname: '/pet/[id]/edit', params: { id: p.id } })}
                />
              )
            : undefined,
        }}
      />
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
      {p.permissions.viewHealth ? (
        <Button
          title="Health and care"
          onPress={() => router.push({ pathname: '/pet/[id]/health', params: { id: p.id } })}
        />
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(
          [
            ['Emergency card', '/pet/[id]/emergency-card', true],
            ['Vet Visit Prep', '/pet/[id]/vet-visit', p.permissions.viewHealth],
            ['Health Passport', '/pet/[id]/passport', p.permissions.viewHealth],
            ['Checklists', '/pet/[id]/checklists', true],
            ['If lost', '/pet/[id]/lost-pet', true],
          ] as const
        )
          .filter(([, , show]) => show)
          .map(([label, pathname]) => (
            <View key={pathname} style={{ flexGrow: 1, flexBasis: '45%' }}>
              <Button
                title={label}
                variant="secondary"
                onPress={() => router.push({ pathname, params: { id: p.id } })}
              />
            </View>
          ))}
      </View>
      {p.archivedAt ? (
        <Alert
          tone="info"
          title={`${p.name} is archived.`}
          message="Records are kept. Restore to see them in everyday views again."
        />
      ) : null}

      <Card style={{ alignItems: 'center' }}>
        <PetAvatar pet={p} size={128} large />
        <Text variant="display">{p.name}</Text>
        <Text tone="muted">
          {p.breed ? `${p.breed} · ` : ''}
          {SPECIES_LABEL[p.species]}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {[
            p.sex === 'unknown' ? null : p.sex === 'male' ? 'Male' : 'Female',
            age,
            p.latestWeight ? formatWeight(p.latestWeight, unit) : null,
          ]
            .filter(Boolean)
            .map((t) => (
              <View
                key={t}
                style={{
                  backgroundColor: c.surfaceMuted,
                  borderRadius: radius.pill,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                }}
              >
                <Text variant="bodySm" weight="medium">
                  {t}
                </Text>
              </View>
            ))}
        </View>
        {p.permissions.editRecords ? (
          <View
            style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}
          >
            <Button
              title="Take photo"
              variant="secondary"
              loading={busy === 'photo'}
              onPress={() => pickPhoto('camera')}
            />
            <Button
              title="Choose photo"
              variant="secondary"
              onPress={() => pickPhoto('library')}
              disabled={busy === 'photo'}
            />
            {p.hasPhoto ? (
              <Button
                title="Remove"
                variant="ghost"
                onPress={() => run('photo', () => petsApi.removePhoto(p.id))}
              />
            ) : null}
          </View>
        ) : null}
        <Text variant="caption" tone="muted">
          Location details are removed from photos when they’re saved.
        </Text>
      </Card>

      <Card>
        <Text variant="h3">About</Text>
        <View>
          <Row
            label="Date of birth"
            value={
              p.dateOfBirth
                ? formatDateUS(p.dateOfBirth)
                : p.ageIsEstimated
                  ? `Estimated (${age})`
                  : null
            }
          />
          <Row label="Adopted" value={p.adoptionDate ? formatDateUS(p.adoptionDate) : null} />
          <Row
            label="Spayed or neutered"
            value={p.neuterStatus === 'unknown' ? null : NEUTER_LABEL[p.neuterStatus]}
          />
          <Row label="Color or markings" value={p.color} />
          <Row label="Identifying features" value={p.identifyingFeatures} />
          <Row label="Microchip" value={p.microchipNumber} />
          {p.permissions.viewInsurance ? (
            <Row label="Insurance" value={p.insuranceProvider} />
          ) : null}
          <Row label="Notes" value={p.customNotes} />
        </View>
      </Card>

      <Card>
        <Text variant="h3">Vets</Text>
        <Vet title="Primary vet" vet={p.primaryVet} />
        <Vet title="Emergency vet" vet={p.emergencyVet} />
        <Text variant="bodySm" tone="muted">
          {SAFETY_COPY.emergency}
        </Text>
      </Card>

      {p.permissions.viewHealth ? (
        <>
          <Card>
            <Text variant="h3">Health notes</Text>
            <Text variant="caption" tone="muted">
              Entered by your household. Not verified by a vet.
            </Text>
            <Row
              label="Allergies"
              value={p.allergies?.length ? p.allergies.join(', ') : 'None recorded'}
            />
            <Row
              label="Sensitivities"
              value={p.sensitivities?.length ? p.sensitivities.join(', ') : 'None recorded'}
            />
            <Row
              label="Medical conditions"
              value={p.medicalConditions?.length ? p.medicalConditions.join(', ') : 'None recorded'}
            />
            <Row label="Special care" value={p.specialCareNotes} />
          </Card>
          <Card>
            <Text variant="h3">Weight</Text>
            {(weights.data ?? []).length === 0 ? (
              <Text tone="muted">No weights recorded yet.</Text>
            ) : null}
            {(weights.data ?? []).slice(0, 10).map((w) => (
              <View
                key={w.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
              >
                <Text tone="muted" style={{ width: 110 }}>
                  {formatDateUS(w.measuredOn)}
                </Text>
                <Text weight="semibold" style={{ flex: 1 }}>
                  {convertWeight(w.weight, w.unit, unit)} {unit}
                </Text>
                {p.permissions.editRecords ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete weight from ${formatDateUS(w.measuredOn)}`}
                    hitSlop={8}
                    onPress={() =>
                      run('w', async () => {
                        await petsApi.deleteWeight(w.id);
                        await weights.reload();
                      })
                    }
                  >
                    <Trash2 size={18} color={c.textMuted} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {p.permissions.editRecords ? (
              <View
                style={{
                  gap: 10,
                  backgroundColor: c.surfaceMuted,
                  borderRadius: radius.lg,
                  padding: 12,
                }}
              >
                {wf.formError ? <Alert tone="danger" message={wf.formError} /> : null}
                <DateField
                  label="Date"
                  value={wf.values.measuredOn}
                  max={today}
                  onChange={(d) => wf.set('measuredOn', d)}
                  error={wf.errors.measuredOn}
                />
                <TextField
                  label={`Weight (${unit})`}
                  value={wf.values.weight}
                  keyboardType="decimal-pad"
                  onChangeText={(t) => wf.set('weight', t)}
                  error={wf.errors.weight}
                />
                <Button
                  title="Add weight"
                  loading={wf.pending}
                  onPress={async () => {
                    const ok = await wf.submit(null, async () => {
                      const input = weightInputSchema.parse({
                        measuredOn: wf.values.measuredOn ?? today,
                        weight: Number(wf.values.weight),
                        unit,
                      });
                      return petsApi.addWeight(p.id, input);
                    });
                    if (ok) {
                      wf.set('weight', '');
                      await weights.reload();
                      await pet.reload();
                    }
                  }}
                />
              </View>
            ) : null}
          </Card>
        </>
      ) : null}

      {docs.data ? (
        <Card>
          <Text variant="h3">Documents</Text>
          {docs.data.data.length === 0 ? (
            <Text tone="muted">Vet paperwork for {p.name} will appear here.</Text>
          ) : null}
          {docs.data.data.map((d) => (
            <DocRow
              key={d.id}
              doc={d}
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: d.id } })}
            />
          ))}
          {p.permissions.manageDocuments ? (
            <Button
              title="Add a document"
              variant="secondary"
              onPress={() => router.push({ pathname: '/add-document', params: { petId: p.id } })}
            />
          ) : null}
        </Card>
      ) : null}

      {p.permissions.delete ? (
        <Card>
          {p.archivedAt ? (
            <Button
              title={`Restore ${p.name}`}
              variant="secondary"
              loading={busy === 'archive'}
              onPress={() =>
                run('archive', () => petsApi.unarchive(p.id), `${p.name} was restored.`)
              }
            />
          ) : (
            <Button
              title="Archive"
              variant="secondary"
              loading={busy === 'archive'}
              onPress={() =>
                RNAlert.alert(
                  `Archive ${p.name}?`,
                  'Archived pets are hidden from everyday views and reminders, but all records are kept.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Archive',
                      onPress: () =>
                        run('archive', () => petsApi.archive(p.id), `${p.name} was archived.`),
                    },
                  ],
                )
              }
            />
          )}
          <Button title="Delete permanently" variant="ghost" onPress={() => setDeleteOpen(true)} />
        </Card>
      ) : null}

      <Modal
        visible={deleteOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDeleteOpen(false)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View
            style={{
              backgroundColor: c.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              padding: 20,
              paddingBottom: 40,
              gap: 14,
            }}
          >
            <Text variant="h2">Delete {p.name} permanently?</Text>
            <Text tone="muted">
              This removes {p.name}’s profile, photo and weight history and can’t be undone. Type{' '}
              {p.name} to confirm.
            </Text>
            <TextField
              label={`Type ${p.name}`}
              value={typed}
              onChangeText={setTyped}
              autoCorrect={false}
            />
            <Button
              title="Delete forever"
              variant="danger"
              disabled={typed.trim().toLowerCase() !== p.name.trim().toLowerCase()}
              loading={busy === 'delete'}
              onPress={async () => {
                setBusy('delete');
                try {
                  await petsApi.remove(p.id, typed);
                  setDeleteOpen(false);
                  router.back();
                } catch (e) {
                  setMsg({ tone: 'danger', text: errorMessage(e) });
                  setDeleteOpen(false);
                } finally {
                  setBusy(null);
                }
              }}
            />
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => {
                setDeleteOpen(false);
                setTyped('');
              }}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
