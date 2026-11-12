'use client';
import { useState } from 'react';
import { supportRequestSchema, SUPPORT_TYPES } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { SelectField, TextField } from './ui/field';

const typeLabels: Record<(typeof SUPPORT_TYPES)[number], string> = {
  contact: 'General question',
  bug_report: 'Report a problem',
  feedback: 'Feedback or idea',
  account_deletion_help: 'Help deleting my account',
  billing: 'Billing',
};

export function SupportForm({ defaultEmail = '' }: { defaultEmail?: string }) {
  const [sent, setSent] = useState(false);
  const { submit, pending, fieldErrors, formError } = useSubmit(supportRequestSchema, (input) =>
    apiFetch('/support/requests', { body: input }),
  );

  if (sent) {
    return (
      <Alert tone="success" title="Message sent">
        Thanks — we received your message and will reply by email.
      </Alert>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const ok = await submit({
          type: f.get('type'),
          email: f.get('email'),
          subject: f.get('subject'),
          message: f.get('message'),
          website: f.get('website') || undefined,
          appPlatform: 'web',
        });
        if (ok) setSent(true);
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <SelectField
        label="What’s this about?"
        name="type"
        defaultValue="contact"
        error={fieldErrors.type}
      >
        {SUPPORT_TYPES.map((t) => (
          <option key={t} value={t}>
            {typeLabels[t]}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Your email"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={defaultEmail}
        error={fieldErrors.email}
      />
      <TextField label="Subject" name="subject" error={fieldErrors.subject} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="support-message" className="text-sm font-semibold text-ink">
          Message
        </label>
        <textarea
          id="support-message"
          name="message"
          rows={6}
          aria-invalid={fieldErrors.message ? true : undefined}
          aria-describedby={fieldErrors.message ? 'support-message-err' : undefined}
          className={`w-full rounded-md border bg-surface px-3.5 py-3 text-base text-ink ${fieldErrors.message ? 'border-danger' : 'border-line'}`}
        />
        {fieldErrors.message && (
          <p id="support-message-err" role="alert" className="text-sm font-medium text-danger">
            {fieldErrors.message}
          </p>
        )}
      </div>
      {/* Honeypot: hidden from people, bots fill it in. */}
      <div aria-hidden className="absolute left-[-9999px]">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div>
        <Button type="submit" loading={pending}>
          Send message
        </Button>
      </div>
    </form>
  );
}
