import type { CardDto } from '@pawpilot/shared';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { when } from '@/components/household-ui';
import { ReportView } from '@/components/report-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { downloadAndShare, reportsApi } from '@/lib/reports';

type Person = { name: string; phone: string; relation: string | null };

/**
 * Emergency Pet Card. Every successful load is kept on this phone, so the card still opens with
 * no signal (it shows when that copy was saved).
 */
export default function EmergencyCardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [card, setCard] = useState<CardDto | null>(null);
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [notes, setNotes] = useState('');
  const [flags, setFlags] = useState({
    showOwnerPhone: true,
    includeAllergies: true,
    includeMedications: true,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger' | 'warning'; text: string } | null>(
    null,
  );

  const fill = (c: CardDto) => {
    setCard(c);
    setPeople(c.emergencyContacts);
    setNotes(c.importantNotes ?? '');
    setFlags({
      showOwnerPhone: c.showOwnerPhone,
      includeAllergies: c.includeAllergies,
      includeMedications: c.includeMedications,
    });
  };
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void (async () => {
        try {
          const c = await reportsApi.card(id);
          if (!cancelled) {
            fill(c);
            setOfflineSince(null);
          }
        } catch (e) {
          const cached = await reportsApi.cachedCard(id);
          if (cancelled) return;
          if (cached && e instanceof ApiError && e.code === 'UPSTREAM_UNAVAILABLE') {
            fill(cached.card);
            setOfflineSince(cached.savedAt);
          } else setMsg({ tone: 'danger', text: errorMessage(e) });
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [id]),
  );

  if (!card)
    return (
      <Screen edges="none">
        {msg ? <Alert tone={msg.tone} message={msg.text} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  const tz = card.content.timezone ?? 'America/New_York';
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Emergency card' }} />
      {offlineSince ? (
        <Alert
          tone="warning"
          title="You’re offline"
          message={`Showing the copy saved on this phone on ${when(offlineSince, tz)}.`}
        />
      ) : null}
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
      <ReportView content={card.content} />
      {!offlineSince ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button
              title="Save image"
              variant="secondary"
              loading={busy === 'png'}
              onPress={async () => {
                setBusy('png');
                try {
                  await downloadAndShare(
                    `/pets/${id}/emergency-card/file?format=png`,
                    `${card.petName}-emergency-card.png`,
                    'Emergency card',
                  );
                } catch (e) {
                  setMsg({ tone: 'danger', text: errorMessage(e) });
                } finally {
                  setBusy(null);
                }
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="PDF"
              variant="secondary"
              loading={busy === 'pdf'}
              onPress={async () => {
                setBusy('pdf');
                try {
                  await downloadAndShare(
                    `/pets/${id}/emergency-card/file?format=pdf`,
                    `${card.petName}-emergency-card.pdf`,
                    'Emergency card',
                  );
                } catch (e) {
                  setMsg({ tone: 'danger', text: errorMessage(e) });
                } finally {
                  setBusy(null);
                }
              }}
            />
          </View>
        </View>
      ) : null}
      {card.canEdit && !offlineSince ? (
        editing ? (
          <Card>
            <Text variant="h3">What’s on the card</Text>
            {people.map((p, i) => (
              <View key={i} style={{ gap: 8 }}>
                <TextField
                  label={`Contact ${i + 1}: name`}
                  value={p.name}
                  onChangeText={(v) =>
                    setPeople(people.map((x, j) => (j === i ? { ...x, name: v } : x)))
                  }
                />
                <TextField
                  label="Phone"
                  keyboardType="phone-pad"
                  value={p.phone}
                  onChangeText={(v) =>
                    setPeople(people.map((x, j) => (j === i ? { ...x, phone: v } : x)))
                  }
                />
                <TextField
                  label="Relationship (optional)"
                  value={p.relation ?? ''}
                  onChangeText={(v) =>
                    setPeople(people.map((x, j) => (j === i ? { ...x, relation: v } : x)))
                  }
                />
                <Button
                  title="Remove this contact"
                  variant="ghost"
                  onPress={() => setPeople(people.filter((_, j) => j !== i))}
                />
              </View>
            ))}
            {people.length < 4 ? (
              <Button
                title="Add a contact"
                variant="secondary"
                onPress={() => setPeople([...people, { name: '', phone: '', relation: null }])}
              />
            ) : null}
            <Checkbox
              label="Show the owner’s phone number"
              checked={flags.showOwnerPhone}
              onChange={(v) => setFlags({ ...flags, showOwnerPhone: v })}
            />
            <Checkbox
              label="Show allergies and medical conditions"
              checked={flags.includeAllergies}
              onChange={(v) => setFlags({ ...flags, includeAllergies: v })}
            />
            <Checkbox
              label="Show current medications"
              checked={flags.includeMedications}
              onChange={(v) => setFlags({ ...flags, includeMedications: v })}
            />
            <TextField
              label="Important notes (optional)"
              value={notes}
              onChangeText={setNotes}
              multiline
              maxLength={600}
              hint="For example: “Has seizures — keep calm and time them.”"
            />
            <Text variant="bodySm" tone="muted">
              Everyone who can see {card.petName} sees what you choose to show, including sitters
              during their visit.
            </Text>
            <Button
              title="Save card"
              loading={busy === 'save'}
              onPress={async () => {
                setBusy('save');
                setMsg(null);
                try {
                  fill(
                    await reportsApi.updateCard(id, {
                      emergencyContacts: people
                        .map((p) => ({
                          name: p.name.trim(),
                          phone: p.phone.trim(),
                          relation: p.relation?.trim() || null,
                        }))
                        .filter((p) => p.name || p.phone),
                      ...flags,
                      importantNotes: notes,
                    }),
                  );
                  setEditing(false);
                  setMsg({ tone: 'success', text: 'Card saved.' });
                } catch (e) {
                  setMsg({ tone: 'danger', text: errorMessage(e) });
                } finally {
                  setBusy(null);
                }
              }}
            />
          </Card>
        ) : (
          <Button title="Edit the card" onPress={() => setEditing(true)} />
        )
      ) : null}
      <Text variant="bodySm" tone="muted">
        This card is kept on your phone so it opens without a connection.
      </Text>
    </Screen>
  );
}
