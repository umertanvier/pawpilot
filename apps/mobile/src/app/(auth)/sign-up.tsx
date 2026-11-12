import {
  PASSWORD_STRENGTH_LABEL,
  deviceTimeZone,
  passwordStrength,
  signUpSchema,
} from '@pawpilot/shared';
import { Link, router } from 'expo-router';
import { View } from 'react-native';
import { Brand } from '@/components/brand';
import { SocialButtons } from '@/components/social-buttons';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { useForm } from '@/lib/use-form';

export default function SignUp() {
  const f = useForm({
    fullName: '',
    email: '',
    password: '',
    ageConfirmed: false,
    termsAccepted: false,
  });
  const pw = f.values.password;
  const onSubmit = async () => {
    const ok = await f.submit(signUpSchema, (input) =>
      api('/auth/signup', { body: { ...input, timezone: deviceTimeZone() } }),
    );
    if (ok)
      router.replace({
        pathname: '/check-email',
        params: { email: f.values.email.trim().toLowerCase() },
      });
  };
  return (
    <Screen>
      <Brand />
      <Card>
        <View style={{ gap: 4 }}>
          <Text variant="h1">Create your account</Text>
          <Text tone="muted">Free for one pet. No card needed.</Text>
        </View>
        <SocialButtons />
        {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
        <TextField
          label="Your name"
          value={f.values.fullName}
          onChangeText={(t) => f.set('fullName', t)}
          error={f.errors.fullName}
          autoComplete="name"
          textContentType="name"
        />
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
          value={pw}
          onChangeText={(t) => f.set('password', t)}
          error={f.errors.password}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          hint={
            pw
              ? `Strength: ${PASSWORD_STRENGTH_LABEL[passwordStrength(pw)]}`
              : 'At least 10 characters. A short phrase works well.'
          }
        />
        <Checkbox
          checked={f.values.ageConfirmed}
          onChange={(v) => f.set('ageConfirmed', v)}
          label="I’m 18 or older."
          error={f.errors.ageConfirmed}
        />
        <Checkbox
          checked={f.values.termsAccepted}
          onChange={(v) => f.set('termsAccepted', v)}
          label="I agree to the Terms and Privacy Policy."
          error={f.errors.termsAccepted}
        />
        <Button title="Create account" loading={f.pending} onPress={onSubmit} />
      </Card>
      <Link href="/sign-in" style={{ alignSelf: 'center', paddingVertical: 12 }}>
        <Text tone="muted">
          Already have an account?{' '}
          <Text tone="primary" weight="semibold">
            Sign in
          </Text>
        </Text>
      </Link>
    </Screen>
  );
}
