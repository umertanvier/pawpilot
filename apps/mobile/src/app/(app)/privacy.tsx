import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { when } from '@/components/household-ui';
import { ReauthModal } from '@/components/reauth-modal';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { api, ApiError, errorMessage } from '@/lib/api';
import { downloadAndShare, reportsApi, type LinkOverview } from '@/lib/reports';
import { useAuth } from '@/lib/auth';

export default function Privacy() {
  const { me, refreshMe } = useAuth();
  const [v, setV] = useState({
    aiProcessingConsent: me?.privacy.aiProcessingConsent ?? false,
    marketingEmailOptIn: me?.privacy.marketingEmailOptIn ?? false,
    analyticsOptIn: me?.privacy.analyticsOptIn ?? false,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [links, setLinks] = useState<LinkOverview[] | null>(null);
  const [docs, setDocs] = useState(true);
  const [exportMsg, setExportMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null,
  );
  const [reauth, setReauth] = useState(false);
  const [exporting, setExporting] = useState(false);
  const loadLinks = useCallback(async () => {
    try {
      setLinks(await reportsApi.allLinks());
    } catch {
      setLinks([]);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void loadLinks();
    }, [loadLinks]),
  );
  const tz = me?.timezone ?? 'America/New_York';
  const now = Date.now();
  const active = (links ?? []).filter((l) => !l.revokedAt && new Date(l.expiresAt).getTime() > now);
  const runExport = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadAndShare('/me/export', `pawpilot-data-${stamp}.zip`, 'Your PawPilot data', {
        method: 'POST',
        body: { includeDocuments: docs },
      });
      setExportMsg({
        tone: 'success',
        text: 'Your file is ready. Open README.txt inside for what’s included.',
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED') setReauth(true);
      else setExportMsg({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setExporting(false);
    }
  };
  return (
    <Screen edges="none">
      <Card>
        {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}
        <Checkbox
          checked={v.aiProcessingConsent}
          onChange={(x) => setV({ ...v, aiProcessingConsent: x })}
          label="Let AI read documents I upload."
        />
        <Text variant="bodySm" tone="muted" style={{ marginLeft: 36, marginTop: -8 }}>
          Document contents are sent to our AI provider (OpenAI) to pull out details for you to
          review. If off, you can still upload and enter details yourself.
        </Text>
        <Checkbox
          checked={v.marketingEmailOptIn}
          onChange={(x) => setV({ ...v, marketingEmailOptIn: x })}
          label="Send me occasional product news by email."
        />
        <Checkbox
          checked={v.analyticsOptIn}
          onChange={(x) => setV({ ...v, analyticsOptIn: x })}
          label="Share anonymous usage statistics."
        />
        <Button
          title="Save privacy choices"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            setMsg(null);
            try {
              await api('/me/privacy', { method: 'PATCH', body: v });
              await refreshMe();
              setMsg({ tone: 'success', text: 'Privacy choices saved.' });
            } catch (e) {
              setMsg({ tone: 'danger', text: errorMessage(e) });
            } finally {
              setBusy(false);
            }
          }}
        />
      </Card>
      <Card>
        <Text variant="h3">Shared links</Text>
        <Text tone="muted">
          Links you’ve made to reports. Each expires on its own and can be turned off here.
        </Text>
        {links === null ? <Text tone="muted">Loading…</Text> : null}
        {links && active.length === 0 ? <Text tone="muted">No active links.</Text> : null}
        {active.map((l) => (
          <View key={l.id} style={{ gap: 4 }}>
            <Text weight="semibold">
              {l.kindLabel}: {l.subject}
            </Text>
            <Text variant="bodySm" tone="muted">
              Until {when(l.expiresAt, tz)} · {l.hasPasscode ? 'passcode' : 'no passcode'} · opened{' '}
              {l.accessCount}×
            </Text>
            <Button
              title="Turn off"
              variant="secondary"
              onPress={async () => {
                try {
                  await reportsApi.revokeLink(l.id);
                  await loadLinks();
                } catch (e) {
                  setMsg({ tone: 'danger', text: errorMessage(e) });
                }
              }}
            />
          </View>
        ))}
      </Card>
      <Card>
        <Text variant="h3">Download my data</Text>
        <Text tone="muted">
          A ZIP file with everything you can see in PawPilot: your records as spreadsheet (CSV) and
          JSON files, your documents and your pets’ photos.
        </Text>
        {exportMsg ? <Alert tone={exportMsg.tone} message={exportMsg.text} /> : null}
        <Checkbox
          checked={docs}
          onChange={setDocs}
          label="Include uploaded documents (larger download)"
        />
        <Text variant="bodySm" tone="muted">
          We’ll ask for your password first. Security secrets such as share-link passcodes are never
          included.
        </Text>
        <Button title="Download my data" loading={exporting} onPress={() => void runExport()} />
      </Card>
      <ReauthModal
        visible={reauth}
        onCancel={() => setReauth(false)}
        onDone={() => {
          setReauth(false);
          void runExport();
        }}
      />
    </Screen>
  );
}
