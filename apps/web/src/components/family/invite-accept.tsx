'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ROLE_DESCRIPTION, ROLE_LABELS, type InvitationPreviewDto } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { dateTimeIn, shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button, ButtonLink } from '../ui/button';

export function InviteAccept({
  token,
  preview,
  problem,
  signedInEmail,
  hasHousehold,
}: {
  token: string;
  preview: InvitationPreviewDto | null;
  problem: string | null;
  signedInEmail: string | null;
  hasHousehold: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  const here = `/invite/${token}`;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  if (!preview) {
    return (
      <Card>
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          This invitation isn’t available
        </h1>
        <p className="mt-2 text-[15px] text-muted">{problem}</p>
        <div className="mt-6">
          <ButtonLink href={signedInEmail ? '/dashboard' : '/'} variant="secondary">
            {signedInEmail ? 'Go to PawPilot' : 'Back to the home page'}
          </ButtonLink>
        </div>
      </Card>
    );
  }
  const closed = preview.status !== 'pending';
  const role = ROLE_LABELS[preview.role].toLowerCase();
  const who = preview.inviterName ? `${preview.inviterName} invited you` : 'You’ve been invited';
  return (
    <Card>
      <p className="text-[15px] font-semibold text-primary-strong">Invitation</p>
      <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight text-ink">
        {who} to help care for {preview.petNames.length ? listNames(preview.petNames) : 'the pets'}{' '}
        in {preview.householdName}.
      </h1>
      <dl className="mt-5 grid gap-3 text-[15px]">
        <div>
          <dt className="text-sm font-semibold text-muted">Your role</dt>
          <dd className="text-ink">
            <span className="font-semibold">{ROLE_LABELS[preview.role]}</span> —{' '}
            {ROLE_DESCRIPTION[preview.role]}
          </dd>
        </div>
        {preview.sitterStartsAt && preview.sitterExpiresAt && (
          <div>
            <dt className="text-sm font-semibold text-muted">When</dt>
            <dd className="text-ink">
              {dateTimeIn(preview.sitterStartsAt, tz)} → {dateTimeIn(preview.sitterExpiresAt, tz)}
            </dd>
          </div>
        )}
        {preview.message && (
          <div>
            <dt className="text-sm font-semibold text-muted">Their note</dt>
            <dd className="whitespace-pre-wrap text-ink">“{preview.message}”</dd>
          </div>
        )}
        {!closed && (
          <div>
            <dt className="text-sm font-semibold text-muted">Reply by</dt>
            <dd className="text-ink">{shortDate(preview.expiresAt.slice(0, 10))}</dd>
          </div>
        )}
      </dl>

      <div className="mt-6 flex flex-col gap-4">
        {declined ? (
          <Alert tone="info">
            You declined this invitation. {preview.inviterName ?? 'The owner'} has been told.
          </Alert>
        ) : closed ? (
          <Alert tone="info">
            {preview.status === 'accepted' && 'This invitation has already been used.'}
            {preview.status === 'expired' && 'This invitation has expired. Ask for a new one.'}
            {preview.status === 'revoked' &&
              'This invitation was cancelled by the person who sent it.'}
            {preview.status === 'declined' && 'This invitation was declined.'}
          </Alert>
        ) : !signedInEmail ? (
          <>
            <p className="text-[15px] text-muted">
              To accept, sign in or create a free PawPilot account using the email address this
              invitation was sent to.
            </p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={`/sign-up?next=${encodeURIComponent(here)}`}>
                Create a free account
              </ButtonLink>
              <ButtonLink href={`/sign-in?next=${encodeURIComponent(here)}`} variant="secondary">
                I already have one
              </ButtonLink>
            </div>
          </>
        ) : preview.emailMatches === false ? (
          <>
            <Alert tone="warning" title="This invitation was sent to a different email">
              You’re signed in as {signedInEmail}. Sign in with the address the invitation was sent
              to, or ask {preview.inviterName ?? 'the owner'} to invite {signedInEmail} instead.
            </Alert>
            <div>
              <Button
                variant="secondary"
                onClick={async () => {
                  await apiFetch('/auth/signout', { body: {} }).catch(() => {});
                  router.push(`/sign-in?next=${encodeURIComponent(here)}`);
                  router.refresh();
                }}
              >
                Switch account
              </Button>
            </div>
          </>
        ) : (
          <>
            {hasHousehold && preview.role !== 'sitter' && (
              <Alert tone="info">
                You already have a household in PawPilot. Accepting adds you to{' '}
                {preview.householdName} as well; this version shows one household at a time, so your
                own stays first.
              </Alert>
            )}
            {error && <Alert tone="danger">{error}</Alert>}
            <div className="flex flex-wrap gap-3">
              <Button
                loading={busy === 'accept'}
                onClick={async () => {
                  setBusy('accept');
                  setError(null);
                  try {
                    await apiFetch('/invitations/accept', { body: { token } });
                    router.replace(
                      preview.role === 'sitter' ? '/sitter?joined=1' : '/dashboard?notice=joined',
                    );
                    router.refresh();
                  } catch (e) {
                    setError(e instanceof ApiClientError ? e.message : 'Please try again.');
                    setBusy(null);
                  }
                }}
              >
                Accept and join as {role}
              </Button>
              <Button
                variant="secondary"
                loading={busy === 'decline'}
                onClick={async () => {
                  setBusy('decline');
                  setError(null);
                  try {
                    await apiFetch('/invitations/decline', { body: { token } });
                    setDeclined(true);
                  } catch (e) {
                    setError(e instanceof ApiClientError ? e.message : 'Please try again.');
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                No thanks
              </Button>
            </div>
            <p className="text-sm text-muted">
              Signed in as {signedInEmail}.{' '}
              <Link href="/dashboard" className="font-semibold text-primary-strong hover:underline">
                Decide later
              </Link>
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

function listNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl bg-surface p-6 shadow-card sm:p-8">{children}</div>;
}
