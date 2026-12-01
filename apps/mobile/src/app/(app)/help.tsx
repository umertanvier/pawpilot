import { HELP_ARTICLES, SUPPORT_TYPES, supportRequestSchema } from '@pawpilot/shared';
import { router } from 'expo-router';
import { LinkCard } from '@/components/money-ui';
import * as Application from 'expo-constants';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useForm } from '@/lib/use-form';
import { radius, useColors } from '@/theme';

const LABELS: Record<(typeof SUPPORT_TYPES)[number], string> = {
  contact: 'Question',
  bug_report: 'Problem',
  feedback: 'Feedback',
  account_deletion_help: 'Account deletion',
  billing: 'Billing',
};

export default function Help() {
  const { me } = useAuth();
  const c = useColors();
  const [sent, setSent] = useState(false);
  const f = useForm({
    type: 'contact' as (typeof SUPPORT_TYPES)[number],
    email: me?.email ?? '',
    subject: '',
    message: '',
  });
  if (sent) {
    return (
      <Screen edges="none">
        <Alert
          tone="success"
          title="Message sent"
          message="Thanks — we received your message and will reply by email."
        />
      </Screen>
    );
  }
  return (
    <Screen edges="none">
      <Text tone="muted">
        For a pet emergency, contact your veterinarian or an emergency animal hospital right away.
      </Text>
      <Text variant="h3" accessibilityRole="header">
        Help articles
      </Text>
      {HELP_ARTICLES.map((a) => (
        <LinkCard
          key={a.slug}
          title={a.title}
          sub={a.summary}
          onPress={() => router.push({ pathname: '/help-article', params: { slug: a.slug } })}
        />
      ))}
      <Text variant="h3" accessibilityRole="header">
        Contact support
      </Text>
      <Card>
        {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
        <Text variant="bodySm" weight="semibold">
          What’s this about?
        </Text>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          accessibilityRole="radiogroup"
        >
          {SUPPORT_TYPES.map((t) => (
            <Pressable
              key={t}
              accessibilityRole="radio"
              accessibilityState={{ checked: f.values.type === t }}
              onPress={() => f.set('type', t)}
              style={{
                minHeight: 40,
                paddingHorizontal: 14,
                borderRadius: radius.pill,
                borderWidth: 1,
                justifyContent: 'center',
                borderColor: f.values.type === t ? c.primary : c.border,
                backgroundColor: f.values.type === t ? c.tilePeach : c.surface,
              }}
            >
              <Text variant="bodySm" weight="semibold">
                {LABELS[t]}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextField
          label="Your email"
          value={f.values.email}
          onChangeText={(t) => f.set('email', t)}
          error={f.errors.email}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <TextField
          label="Subject"
          value={f.values.subject}
          onChangeText={(t) => f.set('subject', t)}
          error={f.errors.subject}
        />
        <TextField
          label="Message"
          value={f.values.message}
          onChangeText={(t) => f.set('message', t)}
          error={f.errors.message}
          multiline
          numberOfLines={6}
          style={{ minHeight: 140, textAlignVertical: 'top', paddingTop: 12 }}
        />
        <Button
          title="Send message"
          loading={f.pending}
          onPress={async () => {
            const ok = await f.submit(supportRequestSchema, (i) =>
              api('/support/requests', {
                body: {
                  ...i,
                  appPlatform: Platform.OS === 'ios' ? 'ios' : 'android',
                  appVersion: Application.default.expoConfig?.version,
                },
              }),
            );
            if (ok) setSent(true);
          }}
        />
      </Card>
    </Screen>
  );
}
