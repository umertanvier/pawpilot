import { createHouseholdSchema, deviceTimeZone } from '@pawpilot/shared';
import { Brand } from '@/components/brand';
import { TimezonePicker } from '@/components/timezone-picker';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useForm } from '@/lib/use-form';

export default function Welcome() {
  const { me, refreshMe, signOut } = useAuth();
  const last = me?.fullName.split(' ').slice(-1)[0];
  const f = useForm({
    name: last ? `${last} household` : '',
    timezone: me?.timezone ?? deviceTimeZone(),
  });
  return (
    <Screen>
      <Brand />
      <Text tone="primary" weight="semibold">
        Step 1 of 6 · Your account is ready
      </Text>
      <Text variant="h1">
        {me?.fullName ? `Welcome, ${me.fullName.split(' ')[0]}.` : 'Welcome.'} Let’s set up your
        household.
      </Text>
      <Text tone="muted">
        A household is the private space for your pets, records and the people who help care for
        them. Only people you invite can see inside.
      </Text>
      <Card>
        {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
        <TextField
          label="Household name"
          value={f.values.name}
          onChangeText={(t) => f.set('name', t)}
          error={f.errors.name}
          maxLength={80}
        />
        <TimezonePicker value={f.values.timezone} onChange={(tz) => f.set('timezone', tz)} />
        <Button
          title="Create household"
          loading={f.pending}
          onPress={async () => {
            if (await f.submit(createHouseholdSchema, (i) => api('/households', { body: i })))
              await refreshMe();
          }}
        />
      </Card>
      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
