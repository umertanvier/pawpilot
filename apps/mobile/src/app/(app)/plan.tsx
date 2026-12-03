import { AUTO_RENEW_TERMS, PLANS, formatBytes, type SubscriptionDto } from '@pawpilot/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { env } from '@/lib/env';
import {
  buy,
  loadPackages,
  manage,
  purchasesAvailable,
  restore,
  type StorePackage,
} from '@/lib/purchases';
import { radius, useColors } from '@/theme';

/** Plan: status in plain words, usage, the store's plans to buy or switch to, restore and manage. */
export default function Plan() {
  const { refreshMe } = useAuth();
  const c = useColors();
  const [s, setS] = useState<SubscriptionDto | null>(null);
  const [pkgs, setPkgs] = useState<StorePackage[] | null>(null);
  const [period, setPeriod] = useState<'monthly' | 'annual'>('annual');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    try {
      const sub = await api<SubscriptionDto>('/subscription');
      setS(sub);
      if (sub.isOwner && purchasesAvailable)
        setPkgs(await loadPackages(sub.householdId).catch(() => []));
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e) });
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /** After the store confirms: ask the server to check with RevenueCat (or wait for the webhook). */
  const settle = async (before: string) => {
    if (s?.billing.sync) await api('/subscription/sync', { body: {} }).catch(() => undefined);
    for (let i = 0; i < 8; i++) {
      const now = await api<SubscriptionDto>('/subscription');
      setS(now);
      if (now.plan !== before || s?.billing.sync) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    await refreshMe();
  };

  if (!s)
    return (
      <Screen edges="none">
        {msg ? <Alert tone={msg.tone} message={msg.text} /> : <Text tone="muted">Loading…</Text>}
      </Screen>
    );
  const plan = PLANS[s.plan];
  const shown = (pkgs ?? []).filter((p) => p.period === period);
  return (
    <Screen edges="none">
      <Text variant="h2" accessibilityRole="header">
        Your plan: {plan.name}
      </Text>
      {s.billingIssue ? (
        <Alert tone="warning" title="Payment problem" message={s.summary} />
      ) : (
        <Text>{s.summary}</Text>
      )}
      {msg ? <Alert tone={msg.tone} message={msg.text} /> : null}

      {s.plan !== 'free' && s.isOwner ? (
        <Button
          title={s.billingIssue ? 'Update payment method' : 'Change or cancel'}
          variant="secondary"
          loading={busy === 'manage'}
          onPress={async () => {
            setBusy('manage');
            try {
              if (purchasesAvailable && (s.store === 'app_store' || s.store === 'play_store'))
                await manage(s.householdId);
              else if (s.manageUrl) await Linking.openURL(s.manageUrl);
              else
                setMsg({
                  tone: 'info',
                  text: `Open your subscriptions in ${s.storeLabel ?? 'the store you subscribed with'}.`,
                });
            } catch (e) {
              setMsg({ tone: 'danger', text: errorMessage(e) });
            } finally {
              setBusy(null);
            }
          }}
        />
      ) : null}
      {!s.isOwner ? <Text tone="muted">Only the household owner can change the plan.</Text> : null}

      <Card>
        <Text variant="h3">Usage</Text>
        {s.usage.map((u) => {
          const pct = Math.min(100, u.limit ? (u.used / u.limit) * 100 : 0);
          const f = (n: number) => (u.unit === 'bytes' ? formatBytes(n) : String(n));
          return (
            <View key={u.key} style={{ gap: 4 }}>
              <Text variant="bodySm" tone="muted">
                {u.label}: {f(u.used)} of {f(u.limit)}
              </Text>
              <View
                style={{
                  height: 8,
                  borderRadius: 99,
                  backgroundColor: c.surfaceMuted,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    height: 8,
                    width: `${pct}%`,
                    backgroundColor: u.over ? c.danger : c.primary,
                  }}
                />
              </View>
              {u.over ? (
                <Text variant="bodySm" tone="danger">
                  Above this plan’s limit — nothing is removed, but you can’t add more.
                </Text>
              ) : null}
            </View>
          );
        })}
      </Card>

      {s.readOnly.length ? (
        <Alert
          tone="info"
          title="Kept for you, read-only"
          message={`Your plan no longer includes ${s.readOnly.map((r) => `${r.label.toLowerCase()} (${r.count})`).join(', ')}. You can still view, export or delete them, or upgrade to change them again.`}
        />
      ) : null}

      {s.isOwner ? (
        purchasesAvailable ? (
          <Card>
            <Text variant="h3">{s.plan === 'free' ? 'Upgrade' : 'Switch plan'}</Text>
            <ChoiceChips
              label="Billing"
              options={[
                { value: 'monthly', label: 'Monthly' },
                { value: 'annual', label: 'Yearly' },
              ]}
              value={period}
              onChange={setPeriod}
            />
            {pkgs === null ? <Text tone="muted">Loading plans…</Text> : null}
            {pkgs && shown.length === 0 ? (
              <Text tone="muted">No plans are available from the store right now.</Text>
            ) : null}
            {shown.map((p) => {
              const current = p.plan === s.plan;
              return (
                <View
                  key={p.id}
                  style={{
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: radius.lg,
                    padding: 14,
                    gap: 6,
                  }}
                >
                  <Text variant="h3">{PLANS[p.plan].name}</Text>
                  <Text weight="bold">
                    {p.price} / {p.period === 'annual' ? 'year' : 'month'}
                  </Text>
                  {p.trial ? (
                    <Text tone="primary" weight="semibold">
                      {p.trial}, then {p.price}
                    </Text>
                  ) : null}
                  <Text variant="bodySm" tone="muted">
                    Up to {PLANS[p.plan].limits.maxPets} pets · {PLANS[p.plan].limits.maxMembers}{' '}
                    other members · {PLANS[p.plan].limits.aiExtractionsPerMonth} AI reads a month
                  </Text>
                  <Button
                    title={
                      current
                        ? 'Your plan'
                        : p.trial && s.plan === 'free'
                          ? 'Start free trial'
                          : `Choose ${PLANS[p.plan].name}`
                    }
                    disabled={current}
                    loading={busy === p.id}
                    onPress={async () => {
                      setBusy(p.id);
                      setMsg(null);
                      try {
                        if (await buy(s.householdId, p)) {
                          await settle(s.plan);
                          setMsg({
                            tone: 'success',
                            text: 'Thank you! Your plan works on every device and on the website.',
                          });
                        }
                      } catch (e) {
                        setMsg({ tone: 'danger', text: errorMessage(e) });
                      } finally {
                        setBusy(null);
                      }
                    }}
                  />
                </View>
              );
            })}
            <Button
              title="Restore purchases"
              variant="ghost"
              loading={busy === 'restore'}
              onPress={async () => {
                setBusy('restore');
                setMsg(null);
                try {
                  await restore(s.householdId);
                  await settle(s.plan);
                  setMsg({ tone: 'success', text: 'Purchases restored.' });
                } catch (e) {
                  setMsg({ tone: 'danger', text: errorMessage(e) });
                } finally {
                  setBusy(null);
                }
              }}
            />
            <Text variant="bodySm" tone="muted">
              {AUTO_RENEW_TERMS}
            </Text>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <Text
                variant="bodySm"
                tone="primary"
                accessibilityRole="link"
                onPress={() => void Linking.openURL(`${env.apiBaseUrl}/terms`)}
              >
                Terms of use
              </Text>
              <Text
                variant="bodySm"
                tone="primary"
                accessibilityRole="link"
                onPress={() => void Linking.openURL(`${env.apiBaseUrl}/privacy`)}
              >
                Privacy policy
              </Text>
            </View>
          </Card>
        ) : (
          <Alert
            tone="info"
            title="Purchases aren’t available in this version"
            message="Plans can be bought in the PawPilot app from the App Store or Google Play. If you already subscribed, your plan shows here automatically."
          />
        )
      ) : null}

      <Card>
        <Text variant="h3">If a paid plan ends</Text>
        <Text>• Nothing is deleted; you can still export everything (Settings → Privacy).</Text>
        <Text>
          • Expenses, Vet Bill Rescue, insurance and Vet Visit Prep become read-only: view, export
          or delete.
        </Text>
        <Text>• Over the Free limits, nothing is removed; you just can’t add more.</Text>
        <Text>• Family members and sitters keep their access.</Text>
      </Card>
    </Screen>
  );
}
