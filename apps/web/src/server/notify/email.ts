import 'server-only';
import { env } from '../env';

/** Email through Resend (D-056). Only used when RESEND_API_KEY and EMAIL_FROM are set. */

export interface EmailMessage {
  to: string;
  subject: string;
  heading: string;
  body: string;
  actionLabel?: string;
  actionUrl?: string;
  footer: string;
  idempotencyKey: string;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function renderEmail(m: EmailMessage): { html: string; text: string } {
  const paragraphs = m.body
    .split(/\n+/)
    .map(
      (p) =>
        `<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#1f2a24">${esc(p)}</p>`,
    )
    .join('');
  const button =
    m.actionUrl && m.actionLabel
      ? `<p style="margin:20px 0"><a href="${esc(m.actionUrl)}" style="display:inline-block;background:#1f5c45;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${esc(m.actionLabel)}</a></p>`
      : '';
  const html = `<!doctype html><html><body style="margin:0;background:#f5f6f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;padding:24px" cellpadding="0" cellspacing="0"><tr><td>
<p style="margin:0 0 16px;font-weight:700;color:#1f5c45">PawPilot</p>
<h1 style="margin:0 0 12px;font-size:20px;color:#1f2a24">${esc(m.heading)}</h1>
${paragraphs}${button}
<p style="margin:24px 0 0;font-size:12px;color:#5d6b63">${esc(m.footer)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    m.heading,
    '',
    m.body,
    m.actionUrl ? `\n${m.actionLabel ?? 'Open'}: ${m.actionUrl}` : '',
    '',
    m.footer,
  ]
    .join('\n')
    .trim();
  return { html, text };
}

export class EmailServiceError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export async function sendEmail(m: EmailMessage): Promise<{ id: string }> {
  if (!env.resendApiKey || !env.emailFrom)
    throw new EmailServiceError('Email is not set up.', false);
  const { html, text } = renderEmail(m);
  const res = await fetch(`${env.resendBaseUrl}/emails`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.resendApiKey}`,
      'content-type': 'application/json',
      'idempotency-key': m.idempotencyKey,
    },
    body: JSON.stringify({ from: env.emailFrom, to: [m.to], subject: m.subject, html, text }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!res.ok || !json?.id) {
    throw new EmailServiceError(
      `Email service error (${res.status}): ${json?.message ?? 'unexpected response'}`.slice(
        0,
        400,
      ),
      res.status === 429 || res.status >= 500,
    );
  }
  return { id: json.id };
}
