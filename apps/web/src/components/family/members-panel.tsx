'use client';
import { Check, Copy, Crown, Mail, Plus, RefreshCw, Shield, UserMinus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  EDITABLE_PERMISSIONS,
  INVITABLE_ROLES,
  PERMISSION_LABEL,
  ROLE_DESCRIPTION,
  ROLE_LABELS,
  ROLE_TEMPLATES,
  inviteSchema,
  normalizePermissions,
  type HouseholdRole,
  type InvitationDto,
  type InvitableRole,
  type MemberDto,
  type PermissionFlags,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { relativeTime, shortDate } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { ReauthDialog } from '../app/reauth-dialog';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';

type PetOption = { id: string; name: string };
type PlanInfo = { code: string; name: string; maxMembers: number; sitterMode: boolean };

const ROLE_TONE: Record<HouseholdRole, string> = {
  owner: 'bg-peach text-primary-strong',
  family: 'bg-sky text-ink',
  caregiver: 'bg-lavender text-ink',
  sitter: 'bg-surface-muted text-ink',
};

export function RolePill({ role }: { role: HouseholdRole }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${ROLE_TONE[role]}`}
    >
      {role === 'owner' && <Crown className="size-3" aria-hidden />}
      {ROLE_LABELS[role]}
    </span>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

export function MembersPanel({
  householdId,
  role,
  plan,
  members,
  invitations,
  pets,
}: {
  householdId: string;
  role: HouseholdRole;
  plan: PlanInfo;
  members: MemberDto[];
  invitations: InvitationDto[];
  pets: PetOption[];
}) {
  const router = useRouter();
  const isOwner = role === 'owner';
  const me = members.find((m) => m.isYou);
  const pending = invitations.filter((i) => i.status === 'pending');
  const seats = members.length + pending.length;
  const seatsLeft = Math.max(0, plan.maxMembers - seats);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [permFor, setPermFor] = useState<MemberDto | null>(null);
  const [removing, setRemoving] = useState<MemberDto | null>(null);
  const [transferTo, setTransferTo] = useState<MemberDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => router.refresh();

  async function run(label: string, fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      setNotice(label);
      refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Something went wrong. Please try again.');
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      <Card aria-labelledby="members-title">
        <CardHeader
          title="People in this household"
          description={
            isOwner
              ? `${seats} of ${plan.maxMembers} ${plan.maxMembers === 1 ? 'seat' : 'seats'} used on the ${plan.name} plan${pending.length ? ` (${pending.length} invitation${pending.length === 1 ? '' : 's'} pending)` : ''}.`
              : 'Everyone who helps care for the pets here. Only the owner can change who has access.'
          }
          action={
            isOwner ? (
              <Button
                size="sm"
                onClick={() => setInviteOpen(true)}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Invite someone
              </Button>
            ) : undefined
          }
        />
        <ul className="flex flex-col divide-y divide-line">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start"
            >
              <div className="flex min-w-0 flex-1 gap-3">
                <span
                  aria-hidden
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-muted text-sm font-bold text-primary-strong"
                >
                  {initials(m.name) || '?'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-ink">
                      {m.name}
                      {m.isYou && <span className="text-muted"> (you)</span>}
                    </p>
                    <RolePill role={m.role} />
                  </div>
                  {m.email && <p className="text-sm text-muted">{m.email}</p>}
                  <p className="mt-1 text-sm text-muted">
                    {m.role === 'owner'
                      ? 'Full access to every pet.'
                      : m.pets.length === 0
                        ? 'No pets yet.'
                        : m.pets
                            .map((p) => `${p.petName}: ${summarize(p.permissions)}`)
                            .join(' · ')}
                  </p>
                  {m.sitterAccess.length > 0 && (
                    <p className="mt-1 text-sm text-muted">
                      {m.sitterAccess
                        .map(
                          (a) =>
                            `${sitterState(a.state)} ${shortDate(a.startsAt.slice(0, 10))} – ${shortDate(a.expiresAt.slice(0, 10))}`,
                        )
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
              {(isOwner || m.isYou) && m.role !== 'owner' && (
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  {isOwner && m.role !== 'sitter' && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPermFor(m)}
                        icon={<Shield className="size-4" aria-hidden />}
                      >
                        Permissions
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          run(
                            `${m.name} is now a ${ROLE_LABELS[m.role === 'family' ? 'caregiver' : 'family'].toLowerCase()}.`,
                            () =>
                              apiFetch(`/households/${householdId}/members/${m.id}`, {
                                method: 'PATCH',
                                body: { role: m.role === 'family' ? 'caregiver' : 'family' },
                              }),
                          )
                        }
                      >
                        Make {m.role === 'family' ? 'caregiver' : 'family member'}
                      </Button>
                      {m.role === 'family' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setTransferTo(m)}
                          icon={<Crown className="size-4" aria-hidden />}
                        >
                          Make owner
                        </Button>
                      )}
                    </>
                  )}
                  {isOwner && m.role === 'sitter' && (
                    <Link
                      href="/family/sitter"
                      className="inline-flex min-h-9 items-center text-sm font-semibold text-primary-strong hover:underline"
                    >
                      Manage sitter access
                    </Link>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setRemoving(m)}
                    icon={<UserMinus className="size-4" aria-hidden />}
                  >
                    {m.isYou ? 'Leave household' : 'Remove'}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {isOwner && members.length === 1 && pending.length === 0 && (
          <div className="mt-4">
            <EmptyState title="It’s just you so far">
              Invite a partner, a family member, a dog walker or a pet sitter. Each person gets only
              the access you choose.
              {plan.maxMembers <= 1 && (
                <>
                  {' '}
                  The {plan.name} plan has one seat;{' '}
                  <Link
                    href="/settings/subscription"
                    className="font-semibold text-primary-strong underline"
                  >
                    Plus adds a second person and Family adds up to 8
                  </Link>
                  .
                </>
              )}
            </EmptyState>
          </div>
        )}
      </Card>

      {isOwner && (
        <Card aria-labelledby="invitations-title">
          <CardHeader
            title="Invitations"
            description="Each invitation is a private link that works once, for the email it was sent to, and expires on its own."
          />
          {invitations.length === 0 ? (
            <p className="text-[15px] text-muted">No invitations yet.</p>
          ) : (
            <InvitationList householdId={householdId} invitations={invitations} onChanged={run} />
          )}
        </Card>
      )}

      <InviteDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        householdId={householdId}
        pets={pets}
        plan={plan}
        seatsLeft={seatsLeft}
        onInvited={() => refresh()}
      />
      {permFor && (
        <PermissionsDialog
          member={permFor}
          pets={pets}
          householdId={householdId}
          onClose={() => setPermFor(null)}
          onSaved={() => {
            setPermFor(null);
            setNotice(`Permissions for ${permFor.name} were saved.`);
            refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        title={removing?.isYou ? 'Leave this household?' : `Remove ${removing?.name}?`}
        confirmLabel={removing?.isYou ? 'Leave household' : 'Remove access'}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          const m = removing!;
          setRemoving(null);
          if (m.isYou) {
            setError(null);
            try {
              await apiFetch(`/households/${householdId}/members/${m.id}`, { method: 'DELETE' });
              router.push('/welcome');
              router.refresh();
            } catch (e) {
              setError(
                e instanceof ApiClientError ? e.message : 'Something went wrong. Please try again.',
              );
            }
            return;
          }
          await run(`${m.name} no longer has access.`, () =>
            apiFetch(`/households/${householdId}/members/${m.id}`, { method: 'DELETE' }),
          );
        }}
      >
        {removing?.isYou
          ? 'You’ll lose access to the pets, records and tasks here right away. Anything you added stays with the household.'
          : 'Their access ends right away, on every device. Tasks assigned to them become unassigned. Nothing they added is deleted.'}
      </ConfirmDialog>
      {transferTo && me && (
        <TransferDialog
          member={transferTo}
          householdId={householdId}
          onClose={() => setTransferTo(null)}
          onDone={() => {
            setTransferTo(null);
            setNotice(`${transferTo.name} is now the owner. You’re a family member.`);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function summarize(p: PermissionFlags): string {
  const f = normalizePermissions(p);
  if (!f.view) return 'hidden';
  const parts = [f.edit_records ? 'edits records' : f.view_health ? 'sees health' : 'profile only'];
  if (f.complete_tasks) parts.push('logs care');
  if (f.manage_documents) parts.push('manages documents');
  else if (f.view_documents) parts.push('sees documents');
  return parts.join(', ');
}
function sitterState(s: string) {
  return (
    { upcoming: 'Sitting', active: 'Sitting now', ended: 'Sat', revoked: 'Access revoked' }[s] ?? s
  );
}

// ───────────────────────────── invitations ─────────────────────────────
function InvitationList({
  householdId,
  invitations,
  onChanged,
}: {
  householdId: string;
  invitations: InvitationDto[];
  onChanged: (label: string, fn: () => Promise<unknown>) => Promise<void>;
}) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const [showPast, setShowPast] = useState(false);
  const pending = invitations.filter((i) => i.status === 'pending');
  const past = invitations.filter((i) => i.status !== 'pending');
  const STATUS: Record<InvitationDto['status'], string> = {
    pending: 'Waiting for a reply',
    accepted: 'Accepted',
    declined: 'Declined',
    revoked: 'Cancelled',
    expired: 'Expired',
  };
  const row = (i: InvitationDto) => (
    <li key={i.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
          <Mail className="size-4 text-muted" aria-hidden />
          <span className="break-all">{i.email}</span>
          <RolePill role={i.role} />
        </p>
        <p className="mt-0.5 text-sm text-muted">
          {STATUS[i.status]}
          {i.status === 'pending' && ` · expires ${shortDate(i.expiresAt.slice(0, 10))}`}
          {i.lastSentAt && ` · sent ${relativeTime(i.lastSentAt)}`}
          {i.resentCount > 0 && ` (${i.resentCount} resend${i.resentCount === 1 ? '' : 's'})`}
        </p>
        {links[i.id] && <CopyLink url={links[i.id]!} />}
      </div>
      {i.status === 'pending' && (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<RefreshCw className="size-4" aria-hidden />}
            onClick={() =>
              onChanged(
                'A fresh invitation was sent. The previous link no longer works.',
                async () => {
                  const r = await apiFetch<InvitationDto>(
                    `/households/${householdId}/invitations/${i.id}`,
                    { method: 'POST', body: {} },
                  );
                  if (r.link) setLinks((l) => ({ ...l, [i.id]: r.link! }));
                },
              )
            }
          >
            Resend
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<X className="size-4" aria-hidden />}
            onClick={() =>
              onChanged('The invitation was cancelled.', () =>
                apiFetch(`/households/${householdId}/invitations/${i.id}`, { method: 'DELETE' }),
              )
            }
          >
            Cancel
          </Button>
        </div>
      )}
    </li>
  );
  return (
    <div>
      {pending.length === 0 && (
        <p className="text-[15px] text-muted">Nothing waiting for a reply.</p>
      )}
      <ul className="divide-y divide-line">{pending.map(row)}</ul>
      {past.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            className="text-sm font-semibold text-primary-strong hover:underline"
            onClick={() => setShowPast((s) => !s)}
          >
            {showPast ? 'Hide' : 'Show'} past invitations ({past.length})
          </button>
          {showPast && <ul className="mt-2 divide-y divide-line">{past.map(row)}</ul>}
        </div>
      )}
    </div>
  );
}

export function CopyLink({ url, label = 'Invitation link' }: { url: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-surface-muted px-3 py-2">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <code className="min-w-0 flex-1 truncate text-sm text-ink" title={url}>
        {url}
      </code>
      <Button
        size="sm"
        variant="secondary"
        icon={
          copied ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )
        }
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          } catch {
            window.prompt('Copy this link', url);
          }
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const toIso = (local: string) => (local ? new Date(local).toISOString() : undefined);

function InviteDialog({
  open,
  onClose,
  householdId,
  pets,
  plan,
  seatsLeft,
  onInvited,
}: {
  open: boolean;
  onClose: () => void;
  householdId: string;
  pets: PetOption[];
  plan: PlanInfo;
  seatsLeft: number;
  onInvited: () => void;
}) {
  const [role, setRole] = useState<InvitableRole>('family');
  const [petIds, setPetIds] = useState<string[]>(pets.map((p) => p.id));
  const [result, setResult] = useState<InvitationDto | null>(null);
  const { submit, pending, fieldErrors, formError } = useSubmit(inviteSchema, (input) =>
    apiFetch<InvitationDto>(`/households/${householdId}/invitations`, { body: input }),
  );
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  const end = new Date(start.getTime() + 3 * 86_400_000);
  const close = () => {
    setResult(null);
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Invite someone"
      wide
      description="They’ll get an email with a private link. They can accept with a free PawPilot account using that same email."
    >
      {result ? (
        <div className="flex flex-col gap-4">
          <Alert
            tone="success"
            title={
              result.emailSent
                ? `Invitation sent to ${result.email}`
                : `Invitation created for ${result.email}`
            }
          >
            {result.emailSent
              ? 'You can also send them this link yourself. It stops working once it’s used, or when the invitation expires.'
              : 'Email isn’t set up in this environment, so send them this link yourself. It stops working once it’s used, or when the invitation expires.'}
          </Alert>
          {result.link && <CopyLink url={result.link} />}
          <div className="flex justify-end">
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const scopePets = petIds.length === pets.length ? undefined : petIds;
            const r = await submit({
              email: String(f.get('email') ?? ''),
              role,
              petScope: scopePets
                ? scopePets.map((petId) => ({ petId, permissions: ROLE_TEMPLATES[role] }))
                : undefined,
              sitterStartsAt:
                role === 'sitter' ? toIso(String(f.get('sitterStartsAt') ?? '')) : undefined,
              sitterExpiresAt:
                role === 'sitter' ? toIso(String(f.get('sitterExpiresAt') ?? '')) : undefined,
              visibleSections: {
                health: f.get('secHealth') === 'on',
                documents: f.get('secDocs') === 'on',
              },
              message: String(f.get('message') ?? '').trim() || null,
              expiresInDays: Number(f.get('expiresInDays') ?? 7),
            });
            if (r) {
              setResult(r);
              onInvited();
            }
          }}
        >
          {formError && (
            <Alert tone={formError.code === 'PLAN_REQUIRED' ? 'warning' : 'danger'}>
              {formError.message}{' '}
              {formError.code === 'PLAN_REQUIRED' && (
                <Link href="/settings/subscription" className="font-semibold underline">
                  See plans
                </Link>
              )}
            </Alert>
          )}
          {seatsLeft === 0 && !formError && (
            <Alert tone="warning">
              Every seat on the {plan.name} plan is taken.{' '}
              <Link href="/settings/subscription" className="font-semibold underline">
                Upgrade to add more people
              </Link>
              , or remove someone first.
            </Alert>
          )}
          <TextField
            label="Their email"
            name="email"
            type="email"
            autoComplete="off"
            required
            error={fieldErrors.email}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold text-ink">Their role</legend>
            {INVITABLE_ROLES.map((r) => (
              <label
                key={r}
                className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${role === r ? 'border-primary bg-surface-muted' : 'border-line'}`}
              >
                <input
                  type="radio"
                  name="role"
                  value={r}
                  checked={role === r}
                  onChange={() => setRole(r)}
                  className="mt-1 size-5 accent-[var(--pp-primary)]"
                />
                <span>
                  <span className="block font-semibold text-ink">{ROLE_LABELS[r]}</span>
                  <span className="block text-sm text-muted">{ROLE_DESCRIPTION[r]}</span>
                  {r === 'sitter' && !plan.sitterMode && (
                    <span className="mt-1 block text-sm font-semibold text-warning">
                      Sitter Mode is part of the Family plan.
                    </span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
          {pets.length > 1 && (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-sm font-semibold text-ink">Which pets</legend>
              {pets.map((p) => (
                <CheckboxField
                  key={p.id}
                  label={p.name}
                  checked={petIds.includes(p.id)}
                  onChange={(e) =>
                    setPetIds((ids) =>
                      e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id),
                    )
                  }
                />
              ))}
              <p className="text-sm text-muted">
                You can fine-tune what they may do for each pet after they join.
              </p>
            </fieldset>
          )}
          {role === 'sitter' && (
            <div className="flex flex-col gap-4 rounded-lg bg-surface-muted p-4">
              <p className="text-sm text-muted">
                The sitter can see the pets and their instructions only between these times. Access
                ends on its own — you can also end it early at any point.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Access starts"
                  name="sitterStartsAt"
                  type="datetime-local"
                  defaultValue={toLocalInput(start)}
                  error={fieldErrors.sitterStartsAt}
                />
                <TextField
                  label="Access ends"
                  name="sitterExpiresAt"
                  type="datetime-local"
                  defaultValue={toLocalInput(end)}
                  error={fieldErrors.sitterExpiresAt}
                />
              </div>
              <CheckboxField
                name="secHealth"
                label="Let the sitter see medications and health details"
              />
              <CheckboxField
                name="secDocs"
                label="Let the sitter see documents (vaccination certificates, for example)"
              />
            </div>
          )}
          <TextAreaField
            label="A note for them (optional)"
            name="message"
            rows={2}
            placeholder="e.g. Thanks for helping with Biscuit while we’re away!"
            error={fieldErrors.message}
          />
          <SelectField label="Invitation expires in" name="expiresInDays" defaultValue="7">
            <option value="1">1 day</option>
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="14">14 days</option>
          </SelectField>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Send invitation
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

// ───────────────────────────── permissions editor ─────────────────────────────
function PermissionsDialog({
  member,
  pets,
  householdId,
  onClose,
  onSaved,
}: {
  member: MemberDto;
  pets: PetOption[];
  householdId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initial: Record<string, PermissionFlags> = {};
  for (const p of pets) {
    const existing = member.pets.find((x) => x.petId === p.id);
    initial[p.id] = existing
      ? normalizePermissions(existing.permissions)
      : normalizePermissions({});
  }
  const [flags, setFlags] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (petId: string, perm: keyof PermissionFlags, on: boolean) =>
    setFlags((f) => {
      const next = { ...f[petId]!, [perm]: on };
      // Turning off "see this pet" turns everything else off too; turning on a detail turns "see" on.
      if (perm === 'view' && !on)
        for (const k of Object.keys(next) as (keyof PermissionFlags)[]) next[k] = false;
      return { ...f, [petId]: normalizePermissions(next) };
    });
  const applyTemplate = (role: 'family' | 'caregiver') =>
    setFlags(Object.fromEntries(pets.map((p) => [p.id, { ...ROLE_TEMPLATES[role] }])));

  return (
    <Dialog
      open
      title={`What ${member.name} can do`}
      wide
      onClose={onClose}
      description="Set this per pet. Changes apply right away."
    >
      <div className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Start from a template:</span>
          <Button size="sm" variant="secondary" onClick={() => applyTemplate('family')}>
            Family member
          </Button>
          <Button size="sm" variant="secondary" onClick={() => applyTemplate('caregiver')}>
            Caregiver
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[15px]">
            <thead>
              <tr className="text-left text-sm text-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Permission
                </th>
                {pets.map((p) => (
                  <th
                    key={p.id}
                    scope="col"
                    className="px-2 py-2 text-center font-semibold text-ink"
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {EDITABLE_PERMISSIONS.map((perm) => (
                <tr key={perm}>
                  <th scope="row" className="py-2.5 pr-3 text-left font-medium text-ink">
                    {PERMISSION_LABEL[perm]}
                  </th>
                  {pets.map((p) => (
                    <td key={p.id} className="px-2 py-2.5 text-center">
                      <input
                        type="checkbox"
                        aria-label={`${PERMISSION_LABEL[perm]} — ${p.name}`}
                        className="size-5 accent-[var(--pp-primary)]"
                        checked={flags[p.id]![perm]}
                        onChange={(e) => set(p.id, perm, e.target.checked)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await apiFetch(`/households/${householdId}/members/${member.id}/permissions`, {
                  method: 'PUT',
                  body: { pets: pets.map((p) => ({ petId: p.id, permissions: flags[p.id] })) },
                });
                onSaved();
              } catch (e) {
                setError(
                  e instanceof ApiClientError
                    ? e.message
                    : 'Something went wrong. Please try again.',
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Save permissions
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

// ───────────────────────────── ownership transfer ─────────────────────────────
function TransferDialog({
  member,
  householdId,
  onClose,
  onDone,
}: {
  member: MemberDto;
  householdId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [step, setStep] = useState<'confirm' | 'reauth'>('confirm');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function transfer() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/households/${householdId}/transfer-ownership`, {
        body: { memberId: member.id },
      });
      onDone();
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'REAUTH_REQUIRED') setStep('reauth');
      else
        setError(
          e instanceof ApiClientError ? e.message : 'Something went wrong. Please try again.',
        );
    } finally {
      setBusy(false);
    }
  }
  if (step === 'reauth')
    return <ReauthDialog open onDone={() => void transfer()} onCancel={onClose} />;
  return (
    <ConfirmDialog
      open
      title={`Make ${member.name} the owner?`}
      confirmLabel="Transfer ownership"
      loading={busy}
      confirmDisabled={typed.trim().toLowerCase() !== 'transfer'}
      onClose={onClose}
      onConfirm={transfer}
    >
      <div className="flex flex-col gap-3">
        <p>
          {member.name} will run the household, including who has access and the subscription. You
          become a family member with full access to every pet. This can only be undone by the new
          owner.
        </p>
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField
          label="Type TRANSFER to confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
        />
      </div>
    </ConfirmDialog>
  );
}
