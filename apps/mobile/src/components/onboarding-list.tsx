import { CheckCircle2, Circle, Clock } from 'lucide-react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SAFETY_COPY } from '@pawpilot/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { radius, useColors } from '@/theme';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Text } from './ui/text';

const STEPS = [
  { key: 'account', title: 'Create your account and household', available: true },
  { key: 'how_it_works', title: 'Learn how PawPilot works', available: true },
  { key: 'add_pet', title: 'Add your first pet', available: true },
  { key: 'upload_records', title: 'Upload existing records', available: true },
  { key: 'set_reminders', title: 'Set up basic reminders', available: false },
  { key: 'invite_members', title: 'Invite household members', available: false },
];

/** Same onboarding as the website; unshipped steps show "Coming soon", never a dead button. */
export function OnboardingList({ state }: { state: Record<string, unknown> }) {
  const c = useColors();
  const { refreshMe } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (state.dismissed) return null;
  const done = (k: string) => state[k] === 'done' || state[k] === 'skipped';
  const update = async (body: Record<string, unknown>) => {
    setBusy(true);
    await api('/me/onboarding', { method: 'PATCH', body }).catch(() => {});
    await refreshMe();
    setBusy(false);
  };
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="h3">Getting started</Text>
        <Button
          title="Hide"
          variant="ghost"
          onPress={() => update({ dismissed: true })}
          disabled={busy}
          style={{ paddingHorizontal: 8 }}
        />
      </View>
      <Text tone="muted" variant="bodySm">
        {STEPS.filter((s) => done(s.key)).length} of {STEPS.length} steps done. You can come back to
        any step later.
      </Text>
      {STEPS.map((s) => {
        const d = done(s.key);
        const Icon = d ? CheckCircle2 : s.available ? Circle : Clock;
        return (
          <View key={s.key} style={{ gap: 8 }}>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 }}
              accessible
              accessibilityLabel={`${s.title}: ${d ? 'done' : s.available ? 'to do' : 'coming soon'}`}
            >
              <Icon size={20} color={d ? c.success : c.textMuted} />
              <Text
                style={{ flex: 1, textDecorationLine: d ? 'line-through' : 'none' }}
                tone={d ? 'muted' : 'default'}
              >
                {s.title}
              </Text>
              {!d && !s.available ? (
                <Text variant="caption" tone="muted">
                  Coming soon
                </Text>
              ) : null}
            </View>
            {!d && s.key === 'upload_records' ? (
              <Button
                title="Add a document"
                variant="secondary"
                onPress={() => router.push('/add-document')}
              />
            ) : null}
            {!d && s.key === 'add_pet' ? (
              <Button
                title="Add a pet"
                variant="secondary"
                onPress={() => router.push('/pet/new')}
              />
            ) : null}
            {!d && s.key === 'how_it_works' ? (
              open ? (
                <View
                  style={{
                    backgroundColor: c.surfaceMuted,
                    borderRadius: radius.md,
                    padding: 14,
                    gap: 6,
                  }}
                >
                  {[
                    'Add each of your pets.',
                    'Upload vet paperwork — PawPilot reads it and shows what it found.',
                    'Check each detail against the original and confirm. Nothing becomes a record until you do.',
                    'Confirmed details become reminders, a health timeline and spending totals.',
                    'Invite family or a sitter and choose what each person sees.',
                  ].map((t, i) => (
                    <Text key={t} variant="bodySm">
                      {i + 1}. {t}
                    </Text>
                  ))}
                  <Text variant="caption" tone="muted">
                    {SAFETY_COPY.notVetAdvice}
                  </Text>
                  <Button
                    title="Got it"
                    loading={busy}
                    onPress={() => update({ step: 'how_it_works', status: 'done' })}
                  />
                </View>
              ) : (
                <Button title="Show me" variant="secondary" onPress={() => setOpen(true)} />
              )
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}
