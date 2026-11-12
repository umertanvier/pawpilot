'use client';
import { useRouter } from 'next/navigation';
import { createHouseholdSchema } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { TextField } from '../ui/field';
import { TimezoneSelect } from './timezone-select';

export function CreateHouseholdForm({
  defaultName,
  defaultTimezone,
}: {
  defaultName: string;
  defaultTimezone: string;
}) {
  const router = useRouter();
  const { submit, pending, fieldErrors, formError } = useSubmit(createHouseholdSchema, (input) =>
    apiFetch('/households', { body: input }),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (await submit({ name: f.get('name'), timezone: f.get('timezone') })) {
          router.replace('/dashboard');
          router.refresh();
        }
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <TextField
        label="Household name"
        name="name"
        defaultValue={defaultName}
        maxLength={80}
        error={fieldErrors.name}
        hint="You can change this later. Example: “The Garcia home”."
      />
      <TimezoneSelect defaultValue={defaultTimezone} error={fieldErrors.timezone} />
      <Button type="submit" loading={pending} size="lg">
        Create household
      </Button>
    </form>
  );
}
