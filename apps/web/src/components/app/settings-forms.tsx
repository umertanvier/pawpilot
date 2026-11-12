'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  changeEmailSchema,
  changePasswordSchema,
  createHouseholdSchema,
  updateProfileSchema,
  type MeResponse,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TimezoneSelect } from './timezone-select';
import { useReauthGuard } from './reauth-dialog';

function Saved({ show, children = 'Saved.' }: { show: boolean; children?: React.ReactNode }) {
  return show ? <Alert tone="success">{children}</Alert> : null;
}

export function ProfileForm({ me }: { me: MeResponse }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const { submit, pending, fieldErrors, formError } = useSubmit(updateProfileSchema, (input) =>
    apiFetch('/me', { method: 'PATCH', body: input }),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(false);
        const f = new FormData(e.currentTarget);
        const blank = (v: FormDataEntryValue | null) =>
          v === null || String(v).trim() === '' ? null : String(v);
        const ok = await submit({
          fullName: f.get('fullName'),
          displayName: blank(f.get('displayName')),
          phone: blank(f.get('phone')),
          timezone: f.get('timezone'),
          weightUnit: f.get('weightUnit'),
          zipCode: blank(f.get('zipCode')),
        });
        if (ok) {
          setSaved(true);
          router.refresh();
        }
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <Saved show={saved}>Your profile was saved.</Saved>
      <TextField
        label="Full name"
        name="fullName"
        defaultValue={me.fullName}
        autoComplete="name"
        error={fieldErrors.fullName}
      />
      <TextField
        label="What should we call you? (optional)"
        name="displayName"
        defaultValue={me.displayName ?? ''}
        error={fieldErrors.displayName}
      />
      <TextField
        label="Phone (optional)"
        name="phone"
        type="tel"
        autoComplete="tel"
        defaultValue={me.phone ?? ''}
        error={fieldErrors.phone}
        hint="Only shown on emergency cards you choose to share."
      />
      <TimezoneSelect defaultValue={me.timezone} error={fieldErrors.timezone} />
      <SelectField
        label="Weight unit"
        name="weightUnit"
        defaultValue={me.weightUnit}
        error={fieldErrors.weightUnit}
      >
        <option value="lb">Pounds (lb)</option>
        <option value="kg">Kilograms (kg)</option>
      </SelectField>
      <TextField
        label="ZIP code (optional)"
        name="zipCode"
        inputMode="numeric"
        maxLength={5}
        autoComplete="postal-code"
        defaultValue={me.zipCode ?? ''}
        error={fieldErrors.zipCode}
        hint="Used only to find nearby financial assistance programs."
      />
      <div>
        <Button type="submit" loading={pending}>
          Save profile
        </Button>
      </div>
    </form>
  );
}

export function HouseholdForm({
  id,
  name,
  timezone,
  isOwner,
}: {
  id: string;
  name: string;
  timezone: string;
  isOwner: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const { submit, pending, fieldErrors, formError } = useSubmit(createHouseholdSchema, (input) =>
    apiFetch(`/households/${id}`, { method: 'PATCH', body: input }),
  );
  if (!isOwner)
    return <Alert tone="info">Only the household owner can change these settings.</Alert>;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(false);
        const f = new FormData(e.currentTarget);
        if (await submit({ name: f.get('name'), timezone: f.get('timezone') })) {
          setSaved(true);
          router.refresh();
        }
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <Saved show={saved}>Household updated.</Saved>
      <TextField
        label="Household name"
        name="name"
        defaultValue={name}
        maxLength={80}
        error={fieldErrors.name}
      />
      <TimezoneSelect defaultValue={timezone} error={fieldErrors.timezone} />
      <div>
        <Button type="submit" loading={pending}>
          Save household
        </Button>
      </div>
    </form>
  );
}

export function PrivacyForm({ me }: { me: MeResponse }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(false);
        setError(null);
        setBusy(true);
        const f = new FormData(e.currentTarget);
        try {
          await apiFetch('/me/privacy', {
            method: 'PATCH',
            body: {
              aiProcessingConsent: f.get('ai') === 'on',
              marketingEmailOptIn: f.get('marketing') === 'on',
              analyticsOptIn: f.get('analytics') === 'on',
            },
          });
          setSaved(true);
          router.refresh();
        } catch (err) {
          setError(err instanceof ApiClientError ? err.message : 'Please try again.');
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <Saved show={saved}>Privacy choices saved.</Saved>
      <CheckboxField
        name="ai"
        defaultChecked={me.privacy.aiProcessingConsent}
        label={
          <>
            <strong>Let AI read documents I upload.</strong> Document contents are sent to our AI
            provider (OpenAI) to pull out details for you to review. If this is off, you can still
            upload and enter details yourself.
          </>
        }
      />
      <CheckboxField
        name="marketing"
        defaultChecked={me.privacy.marketingEmailOptIn}
        label="Send me occasional product news by email."
      />
      <CheckboxField
        name="analytics"
        defaultChecked={me.privacy.analyticsOptIn}
        label="Share anonymous usage statistics to help improve PawPilot."
      />
      <div>
        <Button type="submit" loading={busy}>
          Save privacy choices
        </Button>
      </div>
    </form>
  );
}

export function SecurityForms({ email }: { email: string }) {
  const router = useRouter();
  const { guard, dialog } = useReauthGuard();
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const pw = useSubmit(changePasswordSchema, async (input) => input);
  const em = useSubmit(changeEmailSchema, async (input) => input);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setMsg(null);
    setBusy(key);
    try {
      await guard(async () => {
        try {
          await fn();
        } catch (e) {
          if (e instanceof ApiClientError && e.code === 'REAUTH_REQUIRED') throw e;
          setMsg({
            tone: 'danger',
            text: e instanceof ApiClientError ? e.message : 'Please try again.',
          });
        }
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-10">
      {dialog}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <section aria-labelledby="pw-title" className="flex flex-col gap-4">
        <h2 id="pw-title" className="text-lg font-bold">
          Change password
        </h2>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            const input = await pw.submit({
              newPassword: f.get('newPassword'),
              confirmPassword: f.get('confirmPassword'),
            });
            if (!input) return;
            await run('pw', async () => {
              await apiFetch('/me/password', { body: input });
              form.reset();
              setMsg({ tone: 'success', text: 'Your password was changed.' });
            });
          }}
        >
          <TextField
            label="New password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            error={pw.fieldErrors.newPassword}
          />
          <TextField
            label="Confirm new password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            error={pw.fieldErrors.confirmPassword}
          />
          <div>
            <Button type="submit" loading={busy === 'pw'}>
              Change password
            </Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="email-title" className="flex flex-col gap-4">
        <h2 id="email-title" className="text-lg font-bold">
          Change email
        </h2>
        <p className="text-[15px] text-muted">
          Currently <strong className="text-ink">{email}</strong>. We’ll ask you to confirm from
          both addresses.
        </p>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const input = await em.submit({
              newEmail: new FormData(e.currentTarget).get('newEmail'),
            });
            if (!input) return;
            await run('email', async () => {
              await apiFetch('/me/email', { body: input });
              setMsg({
                tone: 'success',
                text: 'Check both your current and new inbox to confirm the change.',
              });
            });
          }}
        >
          <TextField
            label="New email"
            name="newEmail"
            type="email"
            autoComplete="email"
            error={em.fieldErrors.newEmail}
          />
          <div>
            <Button type="submit" loading={busy === 'email'}>
              Send confirmation
            </Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="devices-title" className="flex flex-col gap-3">
        <h2 id="devices-title" className="text-lg font-bold">
          Signed-in devices
        </h2>
        <p className="text-[15px] text-muted">
          Lost a phone or used a shared computer? Sign out everywhere, including this browser.
        </p>
        <div>
          <Button
            variant="secondary"
            loading={busy === 'all'}
            onClick={() =>
              run('all', async () => {
                await apiFetch('/auth/signout-all', { body: {} });
                router.replace('/sign-in?error=signed_out');
              })
            }
          >
            Sign out of all devices
          </Button>
        </div>
      </section>
    </div>
  );
}
