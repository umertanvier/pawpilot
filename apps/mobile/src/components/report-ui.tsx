import { REPORT_KIND_LABEL, type ReportContent, type ShareLinkSummary } from '@pawpilot/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { when } from '@/components/household-ui';
import { ReauthModal } from '@/components/reauth-modal';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { reportsApi, type CreatedLink, type ShareInput } from '@/lib/reports';
import { radius, useColors } from '@/theme';

/** A report as it reads (same content as the website preview, PDF and share page). */
export function ReportView({ content }: { content: ReportContent }) {
  const c = useColors();
  const lost = content.kind === 'lost_pet_pack';
  const emergency = content.kind === 'emergency_card';
  const tz = content.timezone ?? 'America/New_York';
  return (
    <Card style={emergency ? { borderWidth: 2, borderColor: c.danger } : undefined}>
      <View style={{ flexDirection: lost ? 'column' : 'row', alignItems: 'center', gap: 14 }}>
        {content.photo ? (
          <Image
            source={{ uri: content.photo }}
            style={{ width: lost ? 220 : 72, height: lost ? 220 : 72, borderRadius: radius.lg }}
            accessibilityIgnoresInvertColors
          />
        ) : null}
        <View
          style={{ flex: lost ? undefined : 1, gap: 2, alignItems: lost ? 'center' : 'flex-start' }}
        >
          {emergency ? (
            <View
              style={{
                backgroundColor: c.danger,
                borderRadius: 99,
                paddingHorizontal: 10,
                paddingVertical: 2,
              }}
            >
              <Text variant="caption" weight="bold" style={{ color: '#FFFFFF' }}>
                Emergency pet card
              </Text>
            </View>
          ) : null}
          <Text
            variant={lost ? 'h1' : 'h2'}
            accessibilityRole="header"
            style={lost ? { textAlign: 'center' } : undefined}
          >
            {emergency ? content.title.replace(/^Emergency card: /, '') : content.title}
          </Text>
          {content.subtitle ? (
            <Text tone={lost ? 'default' : 'muted'} weight={lost ? 'semibold' : undefined}>
              {content.subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {!lost ? (
        <Text variant="caption" tone="muted">
          {REPORT_KIND_LABEL[content.kind]} · prepared {when(content.generatedAt, tz)}
          {content.lastUpdated
            ? ` · information last updated ${when(content.lastUpdated, tz)}`
            : ''}
        </Text>
      ) : null}
      {content.sections.map((s) =>
        lost && s.key === 'last_seen' ? null : (
          <View key={s.key} style={{ gap: 4 }}>
            <Text
              variant="h3"
              accessibilityRole="header"
              style={emergency ? { color: c.danger } : undefined}
            >
              {s.label}
            </Text>
            {s.text ? <Text>{s.text}</Text> : null}
            {s.items.map((it, i) => (
              <Text key={i}>• {it}</Text>
            ))}
            {!s.text && !s.items.length ? <Text tone="muted">Nothing recorded yet.</Text> : null}
          </View>
        ),
      )}
      {content.notice ? (
        <View style={{ backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: 12 }}>
          <Text variant="bodySm" tone="muted">
            {content.notice}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * Make an expiring private link to a frozen copy of a report, send it with the share sheet, and
 * turn links off. When the server asks for the password (Lost Pet links), it asks, then retries.
 */
export function SharePanel({
  intro,
  create,
  links,
  timezone,
  shareMessage,
  downloadsLabel = 'Let them download a PDF',
  warning,
  defaultDays = '14',
  onChanged,
}: {
  intro: string;
  create: (input: ShareInput) => Promise<CreatedLink>;
  links: ShareLinkSummary[];
  timezone: string;
  shareMessage: (url: string) => string;
  downloadsLabel?: string;
  warning?: string;
  defaultDays?: string;
  onChanged: () => void;
}) {
  const [days, setDays] = useState(defaultDays);
  const [passcode, setPasscode] = useState('');
  const [downloads, setDownloads] = useState(true);
  const [created, setCreated] = useState<CreatedLink | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reauth, setReauth] = useState(false);
  const now = Date.now();
  const active = links.filter((l) => !l.revokedAt && new Date(l.expiresAt).getTime() > now);

  const run = async () => {
    setBusy('share');
    setError(null);
    try {
      const pc = passcode.trim();
      if (pc && pc.length < 4)
        throw new ApiError('VALIDATION_FAILED', 'Use at least 4 characters for the passcode.');
      setCreated(
        await create({
          expiresInDays: Number(days),
          passcode: pc || null,
          allowDownloads: downloads,
        }),
      );
      setPasscode('');
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED') setReauth(true);
      else setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ gap: 10 }}>
      <Text variant="h3">Share a private link</Text>
      <Text tone="muted">{intro}</Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      {created ? (
        <>
          <Alert
            tone="success"
            title="Link ready"
            message={`Works until ${when(created.expiresAt, timezone)}${created.hasPasscode ? ' and needs the passcode you chose.' : '.'}`}
          />
          <Button
            title="Send the link"
            onPress={() => void Share.share({ message: shareMessage(created.url) })}
          />
          <Button title="Done" variant="secondary" onPress={() => setCreated(null)} />
        </>
      ) : (
        <>
          {warning ? <Alert tone="warning" title="Before you post" message={warning} /> : null}
          <ChoiceChips
            label="Link expires in"
            options={['1', '7', '14', '30', '90'].map((d) => ({
              value: d,
              label: d === '1' ? '1 day' : `${d} days`,
            }))}
            value={days}
            onChange={setDays}
          />
          <TextField
            label="Passcode (optional, 4–32 characters)"
            value={passcode}
            onChangeText={setPasscode}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={32}
            hint="Share it separately — by voice or a different message."
          />
          <Checkbox label={downloadsLabel} checked={downloads} onChange={setDownloads} />
          <Button title="Create link" loading={busy === 'share'} onPress={() => void run()} />
        </>
      )}
      {active.length ? (
        <View style={{ gap: 6 }}>
          <Text weight="semibold">Active links</Text>
          {active.map((l) => (
            <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text variant="bodySm" style={{ flex: 1 }}>
                Until {when(l.expiresAt, timezone)} · {l.hasPasscode ? 'passcode' : 'no passcode'} ·
                opened {l.accessCount}×
              </Text>
              <Button
                title="Turn off"
                variant="ghost"
                loading={busy === l.id}
                onPress={async () => {
                  setBusy(l.id);
                  try {
                    await reportsApi.revokeLink(l.id);
                    onChanged();
                  } catch (e) {
                    setError(errorMessage(e));
                  } finally {
                    setBusy(null);
                  }
                }}
              />
            </View>
          ))}
        </View>
      ) : null}
      <ReauthModal
        visible={reauth}
        onCancel={() => setReauth(false)}
        onDone={() => {
          setReauth(false);
          void run();
        }}
      />
    </Card>
  );
}
