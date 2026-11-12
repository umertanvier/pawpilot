import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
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
    </Screen>
  );
}
