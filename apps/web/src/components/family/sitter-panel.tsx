'use client';
import { CalendarClock, ClipboardList, NotebookPen, Plus, ShieldOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  sitterAccessSchema,
  sitterInstructionsSchema,
  type CareTaskDto,
  type HouseholdRole,
  type SitterAccessDto,
  type SitterInstructionsDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { dateTimeIn } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { TaskForm, type MemberOption, type PetOption } from './tasks-panel';

const STATE_LABEL: Record<SitterAccessDto['state'], { label: string; cls: string }> = {
  upcoming: { label: 'Starts soon', cls: 'bg-info-bg text-info' },
  active: { label: 'Sitting now', cls: 'bg-success-bg text-success' },
  ended: { label: 'Ended', cls: 'bg-surface-muted text-muted' },
  revoked: { label: 'Ended early', cls: 'bg-surface-muted text-muted' },
};

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SitterPanel({
  householdId,
  role,
  timezone,
  planAllows,
  coordination,
  access,
  members,
  pets,
  sitterTasks,
}: {
  householdId: string;
  role: HouseholdRole;
  timezone: string;
  planAllows: boolean;
  coordination: boolean;
  access: SitterAccessDto[];
  members: MemberOption[];
  pets: PetOption[];
  sitterTasks: CareTaskDto[];
}) {
  const router = useRouter();
  const isOwner = role === 'owner';
  const sitters = members.filter((m) => m.role === 'sitter');
  const [creating, setCreating] = useState(false);
  const [instructionsFor, setInstructionsFor] = useState<SitterAccessDto | null>(null);
  const [taskFor, setTaskFor] = useState<SitterAccessDto | null>(null);
  const [editing, setEditing] = useState<SitterAccessDto | null>(null);
  const [revoking, setRevoking] = useState<SitterAccessDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = access.filter((a) => a.state === 'active' || a.state === 'upcoming');
  const past = access.filter((a) => a.state === 'ended' || a.state === 'revoked');

  const card = (a: SitterAccessDto) => {
    const st = STATE_LABEL[a.state];
    const tasks = sitterTasks.filter((t) => t.sitterAccessId === a.id);
    return (
      <li key={a.id} className="flex flex-col gap-3 rounded-lg border border-line p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
              {a.memberName}
              {a.label && <span className="text-muted">· {a.label}</span>}
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${st.cls}`}>
                {st.label}
              </span>
            </p>
            <p className="text-sm text-muted">
              {dateTimeIn(a.startsAt, timezone)} → {dateTimeIn(a.expiresAt, timezone)}
              {a.revokedAt && ` · ended ${dateTimeIn(a.revokedAt, timezone)}`}
            </p>
            <p className="text-sm text-muted">
              {a.petIds.length === pets.length
                ? 'All pets'
                : pets
                    .filter((p) => a.petIds.includes(p.id))
                    .map((p) => p.name)
                    .join(', ') || 'No pets'}{' '}
              · {a.visibleSections.health ? 'sees health details' : 'no health details'} ·{' '}
              {a.visibleSections.documents ? 'sees documents' : 'no documents'} · {tasks.length}{' '}
              task{tasks.length === 1 ? '' : 's'} ·{' '}
              {a.hasInstructions ? 'instructions written' : 'no instructions yet'}
            </p>
          </div>
          {isOwner && (a.state === 'active' || a.state === 'upcoming') && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={<NotebookPen className="size-4" aria-hidden />}
                onClick={() => setInstructionsFor(a)}
              >
                Instructions
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={<ClipboardList className="size-4" aria-hidden />}
                onClick={() => setTaskFor(a)}
              >
                Add task
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={<CalendarClock className="size-4" aria-hidden />}
                onClick={() => setEditing(a)}
              >
                Change dates
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<ShieldOff className="size-4" aria-hidden />}
                onClick={() => setRevoking(a)}
              >
                End access now
              </Button>
            </div>
          )}
        </div>
        {tasks.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm">
            {tasks.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/family/tasks?task=${t.id}`}
                  className="rounded-full bg-surface-muted px-3 py-1 font-semibold text-ink hover:bg-peach"
                >
                  {t.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <CardHeader
          title="Sitter Mode"
          description="A sitter sees exactly what you choose — only between the dates you set. Access ends on its own, and you can end it early any time."
          action={
            isOwner ? (
              <Button
                size="sm"
                icon={<Plus className="size-4" aria-hidden />}
                onClick={() => setCreating(true)}
              >
                Set up a sitter
              </Button>
            ) : undefined
          }
        />
        {!planAllows && (
          <Alert tone="warning">
            Sitter Mode is part of the Family plan.{' '}
            <Link href="/settings/subscription" className="font-semibold underline">
              See plans
            </Link>
          </Alert>
        )}
        {current.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="No sitter set up">
              When someone’s looking after your pets, invite them as a sitter from the People tab
              (or pick an existing sitter here), choose what they can see, write their instructions
              and add the tasks they should do.
            </EmptyState>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">{current.map(card)}</ul>
        )}
        {past.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-primary-strong">
              Past sitters ({past.length})
            </summary>
            <ul className="mt-3 flex flex-col gap-3">{past.map(card)}</ul>
          </details>
        )}
      </Card>

      {creating && (
        <Dialog
          open
          title="Set up a sitter"
          onClose={() => setCreating(false)}
          description={
            sitters.length
              ? 'Choose a sitter who already joined, or invite a new one from the People tab.'
              : undefined
          }
        >
          {sitters.length === 0 ? (
            <div className="flex flex-col gap-4">
              <p className="text-[15px] text-ink">
                Nobody has joined as a sitter yet. Invite them first — their access window is set in
                the invitation.
              </p>
              <div className="flex justify-end">
                <Link
                  href="/family"
                  className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-semibold text-on-primary"
                >
                  Go to People
                </Link>
              </div>
            </div>
          ) : (
            <AccessForm
              householdId={householdId}
              sitters={sitters}
              pets={pets}
              onSaved={() => {
                setCreating(false);
                setNotice('Sitter access was set up.');
                router.refresh();
              }}
            />
          )}
        </Dialog>
      )}
      {editing && (
        <Dialog
          open
          title={`Change ${editing.memberName}’s access`}
          onClose={() => setEditing(null)}
        >
          <AccessForm
            householdId={householdId}
            sitters={sitters}
            pets={pets}
            existing={editing}
            onSaved={() => {
              setEditing(null);
              setNotice('Sitter access was updated.');
              router.refresh();
            }}
          />
        </Dialog>
      )}
      {instructionsFor && (
        <InstructionsDialog
          access={instructionsFor}
          onClose={() => setInstructionsFor(null)}
          onSaved={() => {
            setInstructionsFor(null);
            setNotice('Instructions were saved. The sitter sees them while their access is open.');
            router.refresh();
          }}
        />
      )}
      {taskFor && (
        <Dialog
          open
          title={`A task for ${taskFor.memberName}`}
          wide
          onClose={() => setTaskFor(null)}
          description="Only this sitter sees this task, and only while their access is open."
        >
          <TaskForm
            householdId={householdId}
            role={role}
            coordination={coordination}
            sitterAccessId={taskFor.id}
            members={members.filter((m) => m.id === taskFor.memberId)}
            pets={pets.filter((p) => taskFor.petIds.includes(p.id))}
            onSaved={() => {
              setTaskFor(null);
              setNotice('The sitter task was added.');
              router.refresh();
            }}
          />
        </Dialog>
      )}
      <ConfirmDialog
        open={Boolean(revoking)}
        title={`End ${revoking?.memberName}’s access now?`}
        confirmLabel="End access"
        onClose={() => setRevoking(null)}
        onConfirm={async () => {
          const a = revoking!;
          setRevoking(null);
          setError(null);
          try {
            await apiFetch(`/sitter-access/${a.id}`, { method: 'DELETE' });
            setNotice(`${a.memberName}’s access has ended.`);
            router.refresh();
          } catch (e) {
            setError(e instanceof ApiClientError ? e.message : 'Please try again.');
          }
        }}
      >
        They lose access to the pets, instructions and tasks right away, on every device. Their
        history of what they logged stays.
      </ConfirmDialog>
    </div>
  );
}

function AccessForm({
  householdId,
  sitters,
  pets,
  existing,
  onSaved,
}: {
  householdId: string;
  sitters: MemberOption[];
  pets: PetOption[];
  existing?: SitterAccessDto;
  onSaved: () => void;
}) {
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  const [petIds, setPetIds] = useState<string[]>(existing?.petIds ?? pets.map((p) => p.id));
  const { submit, pending, fieldErrors, formError } = useSubmit(
    existing ? null : sitterAccessSchema,
    (input: Record<string, unknown>) =>
      existing
        ? apiFetch(`/sitter-access/${existing.id}`, {
            method: 'PATCH',
            body: {
              expiresAt: input.expiresAt,
              petIds: input.petIds,
              visibleSections: input.visibleSections,
              label: input.label,
            },
          })
        : apiFetch(`/households/${householdId}/sitter-access`, { body: input }),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const r = await submit({
          memberId: existing?.memberId ?? String(f.get('memberId') ?? ''),
          startsAt: existing
            ? existing.startsAt
            : new Date(String(f.get('startsAt'))).toISOString(),
          expiresAt: new Date(String(f.get('expiresAt'))).toISOString(),
          petIds,
          visibleSections: {
            health: f.get('secHealth') === 'on',
            documents: f.get('secDocs') === 'on',
          },
          label: String(f.get('label') ?? '').trim() || null,
        });
        if (r) onSaved();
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
      {!existing && (
        <SelectField label="Sitter" name="memberId" error={fieldErrors.memberId}>
          {sitters.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
      )}
      <TextField
        label="Label (optional)"
        name="label"
        defaultValue={existing?.label ?? ''}
        placeholder="e.g. Thanksgiving trip"
        error={fieldErrors.label}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {!existing && (
          <TextField
            label="Access starts"
            name="startsAt"
            type="datetime-local"
            defaultValue={toLocalInput(start.toISOString())}
            error={fieldErrors.startsAt}
          />
        )}
        <TextField
          label="Access ends"
          name="expiresAt"
          type="datetime-local"
          defaultValue={toLocalInput(
            existing?.expiresAt ?? new Date(start.getTime() + 3 * 86_400_000).toISOString(),
          )}
          error={fieldErrors.expiresAt}
        />
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold text-ink">Pets they look after</legend>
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
        {fieldErrors.petIds && (
          <p className="text-sm font-medium text-danger">{fieldErrors.petIds}</p>
        )}
      </fieldset>
      <CheckboxField
        name="secHealth"
        label="Show medications and health details"
        defaultChecked={existing?.visibleSections.health ?? false}
      />
      <CheckboxField
        name="secDocs"
        label="Show documents"
        defaultChecked={existing?.visibleSections.documents ?? false}
      />
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {existing ? 'Save changes' : 'Give access'}
        </Button>
      </div>
    </form>
  );
}

function InstructionsDialog({
  access,
  onClose,
  onSaved,
}: {
  access: SitterAccessDto;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [initial, setInitial] = useState<SitterInstructionsDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { submit, pending, fieldErrors, formError } = useSubmit(sitterInstructionsSchema, (input) =>
    apiFetch(`/sitter-access/${access.id}/instructions`, { method: 'PUT', body: input }),
  );
  useEffect(() => {
    let cancelled = false;
    apiFetch<SitterInstructionsDto>(`/sitter-access/${access.id}/instructions`)
      .then((r) => !cancelled && setInitial(r))
      .catch(
        (e) =>
          !cancelled &&
          setLoadError(
            e instanceof ApiClientError ? e.message : 'Could not load the instructions.',
          ),
      );
    return () => {
      cancelled = true;
    };
  }, [access.id]);
  const fields: { key: keyof SitterInstructionsDto; label: string; hint: string; rows?: number }[] =
    [
      { key: 'feeding', label: 'Feeding', hint: 'What, how much, when, and where the food is.' },
      {
        key: 'medication',
        label: 'Medication',
        hint: 'How to give each one. Medications with health access on are also listed automatically.',
      },
      {
        key: 'careNotes',
        label: 'Daily routine and quirks',
        hint: 'Walks, litter, play, what they’re scared of, what calms them.',
      },
      {
        key: 'emergencyNotes',
        label: 'If something goes wrong',
        hint: 'Who to call first, where the carrier is, the nearest emergency vet.',
      },
      { key: 'houseNotes', label: 'House notes', hint: 'Keys, alarm, Wi-Fi, where things are.' },
      {
        key: 'ownerContact',
        label: 'How to reach you',
        hint: 'Phone, messaging app, time zone you’ll be in.',
        rows: 2,
      },
    ];
  return (
    <Dialog
      open
      title={`Instructions for ${access.memberName}`}
      wide
      onClose={onClose}
      description="Written once, shown to the sitter the moment their access opens."
    >
      {loadError && <Alert tone="danger">{loadError}</Alert>}
      {!initial && !loadError && <p className="text-muted">Loading…</p>}
      {initial && (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const body: Record<string, string | null> = {};
            for (const x of fields) body[x.key] = String(f.get(x.key) ?? '').trim() || null;
            if (await submit(body)) onSaved();
          }}
        >
          {formError && <Alert tone="danger">{formError.message}</Alert>}
          {fields.map((x) => (
            <TextAreaField
              key={x.key}
              label={x.label}
              name={x.key}
              rows={x.rows ?? 3}
              hint={x.hint}
              defaultValue={(initial[x.key] as string | null) ?? ''}
              error={fieldErrors[x.key]}
            />
          ))}
          <div className="flex justify-end">
            <Button type="submit" loading={pending}>
              Save instructions
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
