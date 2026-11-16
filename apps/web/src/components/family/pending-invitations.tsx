'use client';
import { Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ROLE_LABELS, type InvitableRole } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';

export type PendingInvitation = {
  id: string;
  householdName: string;
  inviterName: string | null;
  role: InvitableRole;
  expiresAt: string;
};

/** Invitations waiting for the signed-in person — on the dashboard and on the welcome screen. */
export function PendingInvitations({
  invitations,
  standalone = false,
}: {
  invitations: PendingInvitation[];
  standalone?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const list = invitations.filter((i) => !hidden.includes(i.id));
  if (list.length === 0) return null;
  const act = async (i: PendingInvitation, what: 'accept' | 'decline') => {
    setBusy(i.id + what);
    setError(null);
    try {
      await apiFetch(`/invitations/${what}`, { body: { invitationId: i.id } });
      if (what === 'accept') {
        window.location.assign(i.role === 'sitter' ? '/sitter' : '/dashboard?notice=joined');
        return;
      }
      setHidden((h) => [...h, i.id]);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <section
      aria-labelledby="pending-inv"
      className={standalone ? '' : 'rounded-xl bg-sky/60 p-5 sm:p-6'}
    >
      <h2
        id="pending-inv"
        className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink"
      >
        <Mail className="size-5" aria-hidden /> You’ve been invited
      </h2>
      {error && (
        <div className="mt-3">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <ul className="mt-3 flex flex-col gap-3">
        {list.map((i) => (
          <li
            key={i.id}
            className="flex flex-col gap-3 rounded-lg bg-surface p-4 shadow-card sm:flex-row sm:items-center"
          >
            <p className="flex-1 text-[15px] text-ink">
              <span className="font-semibold">{i.inviterName ?? 'Someone'}</span> invited you to
              join <span className="font-semibold">{i.householdName}</span> as a{' '}
              {ROLE_LABELS[i.role].toLowerCase()}.
              <span className="block text-sm text-muted">
                Reply by {shortDate(i.expiresAt.slice(0, 10))}.
              </span>
            </p>
            <div className="flex gap-2">
              <Button size="sm" loading={busy === i.id + 'accept'} onClick={() => act(i, 'accept')}>
                Accept
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busy === i.id + 'decline'}
                onClick={() => act(i, 'decline')}
              >
                Decline
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
