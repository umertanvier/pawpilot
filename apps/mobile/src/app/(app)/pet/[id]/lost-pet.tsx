import type { LostPackDto } from '@pawpilot/shared';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ReportView, SharePanel } from '@/components/report-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { downloadAndShare, reportsApi } from '@/lib/reports';

/** If a pet is lost: details, a printable flyer and a public link (asks for the password). */
export default function LostPetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [pack, setPack] = useState<LostPackDto | null>(null);
  const [f, setF] = useState<Record<string, string | boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const fill = (p: LostPackDto) => {
    setPack(p);
    setF({
      lastSeen: p.lastSeen ?? '',
      identifyingInfo: p.identifyingInfo ?? '',
      extraContact: p.extraContact ?? '',
      showOwnerPhone: p.showOwnerPhone,
      showOwnerEmail: p.showOwnerEmail,
      showEmergencyContacts: p.showEmergencyContacts,
      showMicrochip: p.showMicrochip,
    });
  };
  const load = useCallback(async () => {
    try {
      fill(await reportsApi.lost(id));
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  if (!pack)
    return (
      <Screen edges="none">
        {msg ? <Alert tone={msg.tone} message={msg.text} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  const s = (k: string) => String(f[k] ?? '');
  const b = (k: string) => Boolean(f[k]);
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: `If ${pack.petName} is lost` }} />
      <Alert
        tone="warning"
        title="Act quickly"
        message="Also call your microchip registry, local shelters and animal control, and check with neighbors. PawPilot doesn’t track pets’ locations."
      />
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
      {pack.canEdit ? (
        <Card>
          <TextField
            label="Where and when last seen"
            value={s('lastSeen')}
            onChangeText={(v) => setF({ ...f, lastSeen: v })}
            maxLength={300}
          />
          <TextField
            label="How to recognize them"
            value={s('identifyingInfo')}
            onChangeText={(v) => setF({ ...f, identifyingInfo: v })}
            multiline
            maxLength={1000}
            hint="Collar, markings, behavior."
          />
          <Text weight="semibold">Show on the flyer</Text>
          <Checkbox
            label="My phone number"
            checked={b('showOwnerPhone')}
            onChange={(v) => setF({ ...f, showOwnerPhone: v })}
          />
          <Checkbox
            label="My email address"
            checked={b('showOwnerEmail')}
            onChange={(v) => setF({ ...f, showOwnerEmail: v })}
          />
          <Checkbox
            label="Emergency contacts from the Emergency Pet Card"
            checked={b('showEmergencyContacts')}
            onChange={(v) => setF({ ...f, showEmergencyContacts: v })}
          />
          <Checkbox
            label="The microchip number"
            checked={b('showMicrochip')}
            onChange={(v) => setF({ ...f, showMicrochip: v })}
          />
          <TextField
            label="Another way to reach you (optional)"
            value={s('extraContact')}
            onChangeText={(v) => setF({ ...f, extraContact: v })}
            maxLength={120}
          />
          <Button
            title="Save"
            loading={busy === 'save'}
            onPress={async () => {
              setBusy('save');
              setMsg(null);
              try {
                fill(await reportsApi.updateLost(id, f));
                setMsg({ tone: 'success', text: 'Saved. The flyer is up to date.' });
              } catch (e) {
                setMsg({ tone: 'danger', text: errorMessage(e) });
              } finally {
                setBusy(null);
              }
            }}
          />
        </Card>
      ) : null}
      <ReportView content={pack.content} />
      <Button
        title="Share the flyer (PDF)"
        variant="secondary"
        loading={busy === 'pdf'}
        onPress={async () => {
          setBusy('pdf');
          try {
            await downloadAndShare(
              `/pets/${id}/lost-pet/file`,
              `Lost-${pack.petName}.pdf`,
              'Lost pet flyer',
            );
          } catch (e) {
            setMsg({ tone: 'danger', text: errorMessage(e) });
          } finally {
            setBusy(null);
          }
        }}
      />
      {pack.canShare ? (
        sharing ? (
          <SharePanel
            intro="A page anyone with the link can open — for neighborhood groups, social media or posters."
            warning={`The page shows ${pack.petName}’s photo and the contact details you chose to anyone with the link. We’ll ask for your password first. Turn it off when ${pack.petName} is home.`}
            create={(input) => reportsApi.shareLost(id, input)}
            links={pack.shareLinks}
            timezone={pack.content.timezone ?? 'America/New_York'}
            defaultDays="30"
            downloadsLabel="Let people download the flyer"
            shareMessage={(url) =>
              `Lost ${pack.content.title.replace(/^Lost /, '')} — please help: ${url}`
            }
            onChanged={() => void load()}
          />
        ) : (
          <Button title="Make a link to post" onPress={() => setSharing(true)} />
        )
      ) : null}
    </Screen>
  );
}
