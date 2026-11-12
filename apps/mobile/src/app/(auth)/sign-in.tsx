import { signInSchema } from '@pawpilot/shared';
import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Brand } from '@/components/brand';
import { SocialButtons } from '@/components/social-buttons';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useForm } from '@/lib/use-form';

export default function SignIn() {
  const f = useForm({ email: '', password: '' });
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState(false);

  const onSubmit = () =>
    f.submit(signInSchema, async (input) => {
      setUnverified(false);
      const { error } = await supabase!.auth.signInWithPassword(input);
      if (!error) return true; // navigation follows the session change
      if (error.code === 'email_not_confirmed') {
        setUnverified(true);
        throw new ApiError(
          'EMAIL_NOT_VERIFIED',
          'Please verify your email address first. Check your inbox for our link.',
        );
      }
      if (error.status === 429)
        throw new ApiError(
          'RATE_LIMITED',
          'Too many attempts. Please wait a moment and try again.',
        );
      throw new ApiError(
        'UNAUTHENTICATED',
        'That email and password don’t match. Please try again.',
      );
    });

  return (
    <Screen>
      <Brand />
      <Card>
        <View style={{ gap: 4 }}>
          <Text variant="h1">Welcome back</Text>
          <Text tone="muted">Sign in to see your pets’ care.</Text>
        </View>
        <SocialButtons />
        {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
        {unverified && !resent ? (
          <Button
            title="Send the verification link again"
            variant="ghost"
            onPress={async () => {
              await api('/auth/resend-verification', { body: { email: f.values.email } }).catch(
                () => {},
              );
              setResent(true);
            }}
          />
        ) : null}
        {resent ? (
          <Alert
            tone="success"
            message="If that account needs verifying, a new link is on its way."
          />
        ) : null}
        <TextField
          label="Email"
          value={f.values.email}
          onChangeText={(t) => f.set('email', t)}
          error={f.errors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <TextField
          label="Password"
          value={f.values.password}
          onChangeText={(t) => f.set('password', t)}
          error={f.errors.password}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={onSubmit}
        />
        <Link href="/forgot-password" style={{ alignSelf: 'flex-end' }}>
          <Text tone="primary" weight="semibold" variant="bodySm">
            Forgot your password?
          </Text>
        </Link>
        <Button title="Sign in" loading={f.pending} onPress={onSubmit} />
      </Card>
      <Link href="/sign-up" style={{ alignSelf: 'center', paddingVertical: 12 }}>
        <Text tone="muted">
          New to PawPilot?{' '}
          <Text tone="primary" weight="semibold">
            Create an account
          </Text>
        </Text>
      </Link>
    </Screen>
  );
}
