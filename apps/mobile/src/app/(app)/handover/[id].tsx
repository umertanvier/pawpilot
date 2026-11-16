import type { HandoverReportDto, ShareLinkDto } from '@pawpilot/shared';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, RefreshControl, ScrollView, Share, View } from 'react-native';
import { when } from '@/components/household-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { householdApi, type HandoverContent } from '@/lib/household';
import { useColors } from '@/theme';

export default function HandoverScreen() {
  const c = useColors();
  const { me } = useAuth();
  const tz = me?.households[0]?.timezone ?? 'America/New_York';
  const { id } = useLocalSearchParams<{ id: string }>();
  const [report, setReport] = useState<HandoverReportDto | null>(null);
  const [content, setContent] = useState<HandoverContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sharePanel, setSharePanel] = useState(false);
  const [days, setDays] = useState('14');
  const [passcode, setPasscode] = useState('');
  const [downloads, setDownloads] = useState(true);
  const [created, setCreated] = useState<ShareLinkDto | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, ct] = await Promise.all([householdApi.report(id), householdApi.content(id)]);
      setReport(r);
      setContent(ct);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!report)
    return (
      <View style={{ flex: 1, padding: 16, backgroundColor: c.bg }}>
        <Stack.Screen options={{ title: 'Handover report' }} />
        {error ? <Alert tone="danger" message={error} /> : <Text tone="muted">Loading…</Text>}
      </View>
    );
  const links = report.shareLinks.filter(
    (l) => !l.revokedAt && new Date(l.expiresAt).getTime() > Date.now(),
  );

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <Stack.Screen options={{ title: report.title }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="Share" onPress={() => setSharePanel((s) => !s)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title="Edit"
            variant="secondary"
            onPress={() => router.push({ pathname: '/handover/form', params: { id: report.id } })}
          />
        </View>
      </View>

      {sharePanel ? (
        <Card style={{ gap: 10 }}>
          <Text variant="h3">Share a private link</Text>
          <Text tone="muted">
            A copy of the report as it is right now. Anyone with the link (and the passcode, if you
            set one) can open it until it expires or you turn it off.
          </Text>
          {created ? (
            <>
              <Alert
                tone="success"
                title="Link ready"
                message={`Works until ${when(created.expiresAt, tz)}${created.hasPasscode ? ' and needs the passcode you chose.' : '.'}`}
              />
              <Button
                title="Send the link"
                onPress={() =>
                  Share.share({
                    message: `${report.title} — handover notes for ${content?.householdName ?? 'the pets'}: ${created.url}`,
                  })
                }
              />
              <Button
                title="Done"
                variant="secondary"
                onPress={() => {
                  setCreated(null);
                  setSharePanel(false);
                }}
              />
            </>
          ) : (
            <>
              <ChoiceChips
                label="Link expires in"
                options={['3', '7', '14', '30', '90'].map((d) => ({
                  value: d,
                  label: `${d} days`,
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
                hint="Share it separately — by voice or a different message."
              />
              <Checkbox
                label="Let them download a PDF"
                checked={downloads}
                onChange={setDownloads}
              />
              <Button
                title="Create link"
                loading={busy === 'share'}
                onPress={async () => {
                  setBusy('share');
                  setError(null);
                  try {
                    const l = await householdApi.share(report.id, {
                      expiresInDays: Number(days),
                      passcode: passcode.trim() || null,
                      allowDownloads: downloads,
                    });
                    setCreated(l);
                    setPasscode('');
                    await load();
                  } catch (e) {
                    setError(errorMessage(e));
                  } finally {
                    setBusy(null);
                  }
                }}
              />
            </>
          )}
          {links.length ? (
            <View style={{ gap: 6 }}>
              <Text weight="semibold">Active links</Text>
              {links.map((l) => (
                <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text variant="bodySm" style={{ flex: 1 }}>
                    Until {when(l.expiresAt, tz)} · {l.hasPasscode ? 'passcode' : 'no passcode'} ·
                    opened {l.accessCount}×
                  </Text>
                  <Button
                    title="Turn off"
                    variant="ghost"
                    loading={busy === l.id}
                    onPress={async () => {
                      setBusy(l.id);
                      try {
                        await householdApi.revokeShare(l.id);
                        await load();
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
        </Card>
      ) : null}

      {content ? (
        <Card style={{ gap: 14 }}>
          <View style={{ gap: 2 }}>
            <Text variant="h2">{content.title}</Text>
            <Text tone="muted">
              {content.householdName}
              {content.validFrom && content.validUntil
                ? ` · ${content.validFrom} – ${content.validUntil}`
                : ''}{' '}
              · prepared {content.generatedAt}
            </Text>
          </View>
          {content.sections.map((s) => (
            <View key={s.key} style={{ gap: 4 }}>
              <Text variant="h3">{s.label}</Text>
              {s.text ? <Text>{s.text}</Text> : null}
              {s.items.map((it, i) => (
                <Text key={i}>• {it}</Text>
              ))}
              {!s.text && s.items.length === 0 ? (
                <Text tone="muted">Nothing recorded yet.</Text>
              ) : null}
            </View>
          ))}
        </Card>
      ) : (
        <Text tone="muted">Building the report…</Text>
      )}

      <Button
        title="Delete report"
        variant="ghost"
        onPress={() =>
          RNAlert.alert('Delete this report?', 'Any links you shared stop working right away.', [
            { text: 'Keep', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                try {
                  await householdApi.deleteReport(report.id);
                  router.back();
                } catch (e) {
                  setError(errorMessage(e));
                }
              },
            },
          ])
        }
      />
    </ScrollView>
  );
}
