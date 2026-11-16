'use client';
import {
  AlertTriangle,
  Camera,
  Check,
  ClipboardList,
  Grid3X3,
  Plus,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  TASK_TYPES,
  TASK_TYPE_LABEL,
  careTaskCreateSchema,
  formatTimeOfDay,
  parseRRule,
  type CareTaskDto,
  type HouseholdRole,
  type ResponsibilityMatrixDto,
  type TaskCompletionDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { dateTimeIn, relativeTime } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { LeadPicker, RecurrencePicker, StatusPill, type RecurrenceValue } from '../health/bits';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';

export type MemberOption = { id: string; name: string; role: HouseholdRole; isYou: boolean };
export type PetOption = { id: string; name: string; canEdit: boolean };

export function TasksPanel({
  householdId,
  role,
  timezone,
  coordination,
  tasks,
  members,
  pets,
  matrix,
}: {
  householdId: string;
  role: HouseholdRole;
  timezone: string;
  coordination: boolean;
  tasks: CareTaskDto[];
  members: MemberOption[];
  pets: PetOption[];
  matrix: ResponsibilityMatrixDto;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const openId = sp.get('task');
  const [view, setView] = useState<'list' | 'matrix'>(
    sp.get('view') === 'matrix' ? 'matrix' : 'list',
  );
  const [filterPet, setFilterPet] = useState('');
  const [mine, setMine] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [creating, setCreating] = useState(sp.get('new') === '1');
  const [editing, setEditing] = useState<CareTaskDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canCreate = role === 'owner' || role === 'family' || pets.some((p) => p.canEdit);
  const open = openId ? tasks.find((t) => t.id === openId) : undefined;
  const setOpen = (id: string | null) => {
    const q = new URLSearchParams(sp.toString());
    if (id) q.set('task', id);
    else q.delete('task');
    router.replace(`${pathname}${q.size ? `?${q}` : ''}`, { scroll: false });
  };

  const visible = tasks
    .filter((t) => (showInactive ? true : t.active))
    .filter((t) => (filterPet ? t.petId === filterPet : true))
    .filter((t) =>
      mine ? t.assignees.some((a) => members.find((m) => m.id === a.memberId)?.isYou) : true,
    )
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || (a.nextDue ?? '9').localeCompare(b.nextDue ?? '9'),
    );

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      <Card>
        <CardHeader
          title={view === 'list' ? 'Care tasks' : 'Who does what'}
          description={
            view === 'list'
              ? 'Feeding, walks, litter, grooming — anything that needs doing. Assign each task so nothing is missed or done twice.'
              : 'Every recurring responsibility in one grid. Red means nobody is assigned; amber means more than one person is.'
          }
          action={
            <div className="flex flex-wrap gap-2">
              <div
                role="group"
                aria-label="View"
                className="inline-flex rounded-full border border-line p-0.5"
              >
                {(['list', 'matrix'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${view === v ? 'bg-primary text-on-primary' : 'text-ink'}`}
                  >
                    {v === 'list' ? (
                      <ClipboardList className="size-4" aria-hidden />
                    ) : (
                      <Grid3X3 className="size-4" aria-hidden />
                    )}
                    {v === 'list' ? 'Tasks' : 'Matrix'}
                  </button>
                ))}
              </div>
              {canCreate && (
                <Button
                  size="sm"
                  onClick={() => setCreating(true)}
                  icon={<Plus className="size-4" aria-hidden />}
                >
                  New task
                </Button>
              )}
            </div>
          }
        />
        {view === 'matrix' ? (
          <Matrix matrix={matrix} timezone={timezone} onOpen={(id) => setOpen(id)} />
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-end gap-3">
              {pets.length > 1 && (
                <div className="w-44">
                  <SelectField
                    label="Pet"
                    value={filterPet}
                    onChange={(e) => setFilterPet(e.target.value)}
                  >
                    <option value="">All pets</option>
                    {pets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
              <CheckboxField
                label="Only mine"
                checked={mine}
                onChange={(e) => setMine(e.target.checked)}
              />
              <CheckboxField
                label="Show paused tasks"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
            </div>
            {visible.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="size-5" aria-hidden />}
                title={tasks.length === 0 ? 'No care tasks yet' : 'Nothing matches those filters'}
                action={
                  canCreate && tasks.length === 0 ? (
                    <Button onClick={() => setCreating(true)}>Add the first task</Button>
                  ) : undefined
                }
              >
                {tasks.length === 0 &&
                  'Start with the daily basics — breakfast, dinner, walks — and assign each one to a person.'}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {visible.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setOpen(t.id)}
                      className="flex w-full flex-col gap-1 py-3.5 text-left hover:bg-surface-muted/60 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                          {t.title}
                          {!t.active && (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold text-muted">
                              Paused
                            </span>
                          )}
                          {t.requiresPhotoProof && (
                            <Camera
                              className="size-4 text-muted"
                              aria-label="Photo proof required"
                            />
                          )}
                        </p>
                        <p className="text-sm text-muted">
                          {TASK_TYPE_LABEL[t.taskType]}
                          {t.petName ? ` · ${t.petName}` : ' · Whole household'} ·{' '}
                          {t.recurrenceText}
                          {t.time ? ` at ${formatTimeOfDay(t.time)}` : ''}
                        </p>
                        <p className="text-sm text-muted">
                          {t.assignees.length === 0 ? (
                            <span className="font-semibold text-danger">Nobody assigned</span>
                          ) : (
                            `Assigned to ${t.assignees.map((a) => a.name).join(', ')}`
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-sm text-muted">
                        {t.nextDue && t.active && <span>{dateTimeIn(t.nextDue, timezone)}</span>}
                        {t.nextDueStatus && t.active && <StatusPill status={t.nextDueStatus} />}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      {open && (
        <TaskDetail
          task={open}
          timezone={timezone}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing(open);
          }}
          onChanged={(msg) => {
            setNotice(msg);
            router.refresh();
          }}
        />
      )}
      {(creating || editing) && (
        <Dialog
          open
          title={editing ? 'Edit task' : 'New care task'}
          wide
          onClose={() => (editing ? setEditing(null) : setCreating(false))}
        >
          <TaskForm
            householdId={householdId}
            role={role}
            coordination={coordination}
            task={editing ?? undefined}
            members={members}
            pets={pets}
            onSaved={(t) => {
              setEditing(null);
              setCreating(false);
              setNotice(editing ? 'The task was updated.' : `“${t.title}” was added.`);
              router.refresh();
            }}
          />
        </Dialog>
      )}
    </div>
  );
}

// ───────────────────────────── matrix ─────────────────────────────
function Matrix({
  matrix,
  timezone,
  onOpen,
}: {
  matrix: ResponsibilityMatrixDto;
  timezone: string;
  onOpen: (taskId: string) => void;
}) {
  if (matrix.rows.length === 0)
    return (
      <p className="text-[15px] text-muted">
        Nothing recurring yet. Add tasks or medications and they’ll appear here.
      </p>
    );
  return (
    <div className="flex flex-col gap-3">
      {(matrix.unassignedCount > 0 || matrix.overlapCount > 0) && (
        <Alert tone="warning">
          {matrix.unassignedCount > 0 &&
            `${matrix.unassignedCount} responsibilit${matrix.unassignedCount === 1 ? 'y has' : 'ies have'} nobody assigned. `}
          {matrix.overlapCount > 0 &&
            `${matrix.overlapCount} ${matrix.overlapCount === 1 ? 'is' : 'are'} assigned to more than one person — agree who really does it.`}
        </Alert>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[15px]">
          <thead>
            <tr className="text-left text-sm text-muted">
              <th scope="col" className="py-2 pr-3 font-semibold">
                Responsibility
              </th>
              {matrix.members.map((m) => (
                <th
                  key={m.memberId}
                  scope="col"
                  className="px-2 py-2 text-center font-semibold text-ink"
                >
                  {m.name}
                  {m.isSitter && (
                    <span className="block text-xs font-medium text-muted">sitter</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {matrix.rows.map((r) => (
              <tr
                key={r.key}
                className={
                  r.unassigned ? 'bg-danger-bg/40' : r.overlapping ? 'bg-warning-bg/40' : ''
                }
              >
                <th scope="row" className="py-2.5 pr-3 text-left font-medium text-ink">
                  {r.kind === 'task' && r.link ? (
                    <button
                      type="button"
                      className="text-left hover:underline"
                      onClick={() => onOpen(r.link!.split('task=')[1]!)}
                    >
                      {r.responsibility}
                    </button>
                  ) : r.link ? (
                    <Link href={r.link} className="hover:underline">
                      {r.responsibility}
                    </Link>
                  ) : (
                    r.responsibility
                  )}
                  <span className="block text-sm font-normal text-muted">
                    {r.frequency}
                    {r.nextDue ? ` · next ${dateTimeIn(r.nextDue, timezone)}` : ''}
                    {r.unassigned && (
                      <span className="ml-1 inline-flex items-center gap-1 font-semibold text-danger">
                        <AlertTriangle className="size-3.5" aria-hidden /> unassigned
                      </span>
                    )}
                    {r.overlapping && (
                      <span className="ml-1 font-semibold text-warning">overlap</span>
                    )}
                  </span>
                </th>
                {matrix.members.map((m) => {
                  const c = r.cells.find((x) => x.memberId === m.memberId);
                  return (
                    <td key={m.memberId} className="px-2 py-2.5 text-center">
                      {c && c.count > 0 ? (
                        <span
                          role="img"
                          className="inline-grid size-7 place-items-center rounded-full bg-success-bg text-success"
                          aria-label="Assigned"
                        >
                          <Check className="size-4" aria-hidden />
                        </span>
                      ) : (
                        <span role="img" className="text-muted" aria-label="Not assigned">
                          –
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ───────────────────────────── detail ─────────────────────────────
function TaskDetail({
  task,
  timezone,
  onClose,
  onEdit,
  onChanged,
}: {
  task: CareTaskDto;
  timezone: string;
  onClose: () => void;
  onEdit: () => void;
  onChanged: (msg: string) => void;
}) {
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dueNow =
    task.nextDue &&
    task.nextDueStatus &&
    ['notified', 'acknowledged', 'unanswered', 'scheduled'].includes(task.nextDueStatus);

  async function complete(status: 'completed' | 'skipped') {
    if (task.requiresPhotoProof && status === 'completed' && !photo) {
      setError('This task needs a photo to be marked done.');
      return;
    }
    setBusy(status);
    setError(null);
    try {
      const c = await apiFetch<TaskCompletionDto>(`/care-tasks/${task.id}/completions`, {
        body: { status, scheduledFor: dueNow ? task.nextDue : null, note: note.trim() || null },
      });
      if (photo && status === 'completed') {
        const res = await fetch(`/api/v1/task-completions/${c.id}/photo`, {
          method: 'PUT',
          body: photo,
          headers: { 'content-type': photo.type || 'application/octet-stream' },
        });
        if (!res.ok)
          throw new ApiClientError(
            'INTERNAL',
            'The task was marked done but the photo didn’t upload. Try again from the history below.',
          );
      }
      onChanged(
        status === 'completed' ? `“${task.title}” marked done.` : `“${task.title}” skipped.`,
      );
      setNote('');
      setPhoto(null);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog
      open
      title={task.title}
      wide
      onClose={onClose}
      description={`${TASK_TYPE_LABEL[task.taskType]}${task.petName ? ` · ${task.petName}` : ' · Whole household'} · ${task.recurrenceText}${task.time ? ` at ${formatTimeOfDay(task.time)}` : ''}`}
    >
      <div className="flex flex-col gap-5">
        {error && <Alert tone="danger">{error}</Alert>}
        <dl className="grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-muted">Assigned to</dt>
            <dd className={task.assignees.length ? 'text-ink' : 'font-semibold text-danger'}>
              {task.assignees.length ? task.assignees.map((a) => a.name).join(', ') : 'Nobody yet'}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-muted">Next due</dt>
            <dd className="flex items-center gap-2 text-ink">
              {task.nextDue
                ? dateTimeIn(task.nextDue, timezone)
                : task.active
                  ? 'No more occurrences'
                  : 'Paused'}
              {task.nextDueStatus && task.active && <StatusPill status={task.nextDueStatus} />}
            </dd>
          </div>
          {task.instructions && (
            <div className="sm:col-span-2">
              <dt className="text-sm font-semibold text-muted">How to do it</dt>
              <dd className="whitespace-pre-wrap text-ink">{task.instructions}</dd>
            </div>
          )}
          {task.notes && (
            <div className="sm:col-span-2">
              <dt className="text-sm font-semibold text-muted">Notes</dt>
              <dd className="whitespace-pre-wrap text-ink">{task.notes}</dd>
            </div>
          )}
        </dl>

        {task.canComplete && task.active && (
          <div className="flex flex-col gap-3 rounded-lg bg-surface-muted p-4">
            <p className="text-sm font-semibold text-ink">
              {dueNow
                ? `Log the ${task.nextDueStatus === 'unanswered' ? 'missed' : 'next'} one (${dateTimeIn(task.nextDue!, timezone)})`
                : 'Log it as done now'}
            </p>
            <TextField
              label="Note (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Ate everything"
            />
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-semibold text-ink" htmlFor={`photo-${task.id}`}>
                Photo {task.requiresPhotoProof ? '(required for this task)' : '(optional)'}
              </label>
              <input
                id={`photo-${task.id}`}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                className="text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => complete('completed')}
                loading={busy === 'completed'}
                icon={<Check className="size-4" aria-hidden />}
              >
                Mark done
              </Button>
              <Button
                variant="secondary"
                onClick={() => complete('skipped')}
                loading={busy === 'skipped'}
                icon={<SkipForward className="size-4" aria-hidden />}
              >
                Skip
              </Button>
            </div>
          </div>
        )}

        <section aria-labelledby={`hist-${task.id}`}>
          <h3 id={`hist-${task.id}`} className="mb-2 text-sm font-semibold text-muted">
            Recent history
          </h3>
          {task.recentCompletions.length === 0 ? (
            <p className="text-[15px] text-muted">Nothing logged yet.</p>
          ) : (
            <ul className="divide-y divide-line text-[15px]">
              {task.recentCompletions.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <StatusPill status={c.status} />
                  <span className="text-ink">
                    {c.completedBy ?? 'Someone'} · {relativeTime(c.completedAt)}
                    {c.scheduledFor && (
                      <span className="text-muted">
                        {' '}
                        (for {dateTimeIn(c.scheduledFor, timezone)})
                      </span>
                    )}
                  </span>
                  {c.note && <span className="text-muted">“{c.note}”</span>}
                  {c.hasPhoto && (
                    <a
                      href={`/api/v1/task-completions/${c.id}/photo`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-semibold text-primary-strong hover:underline"
                    >
                      <Camera className="size-4" aria-hidden /> Photo
                    </a>
                  )}
                  {task.canComplete && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busy === c.id}
                      icon={<RotateCcw className="size-4" aria-hidden />}
                      onClick={async () => {
                        setBusy(c.id);
                        try {
                          await apiFetch(`/task-completions/${c.id}`, { method: 'DELETE' });
                          onChanged('The entry was undone.');
                        } catch (e) {
                          setError(
                            e instanceof ApiClientError ? e.message : 'Could not undo that.',
                          );
                        } finally {
                          setBusy(null);
                        }
                      }}
                    >
                      Undo
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {task.canEdit && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={onEdit}>
              Edit
            </Button>
            <Button
              variant="secondary"
              loading={busy === 'toggle'}
              onClick={async () => {
                setBusy('toggle');
                try {
                  await apiFetch(`/care-tasks/${task.id}`, {
                    method: 'PATCH',
                    body: { active: !task.active },
                  });
                  onChanged(
                    task.active
                      ? 'The task is paused — no reminders until you resume it.'
                      : 'The task is active again.',
                  );
                } catch (e) {
                  setError(e instanceof ApiClientError ? e.message : 'Please try again.');
                } finally {
                  setBusy(null);
                }
              }}
            >
              {task.active ? 'Pause' : 'Resume'}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          </div>
        )}
        <ConfirmDialog
          open={confirmDelete}
          title="Delete this task?"
          confirmLabel="Delete task"
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            setConfirmDelete(false);
            try {
              await apiFetch(`/care-tasks/${task.id}`, { method: 'DELETE' });
              onClose();
              onChanged('The task was deleted.');
            } catch (e) {
              setError(e instanceof ApiClientError ? e.message : 'Please try again.');
            }
          }}
        >
          Its reminders stop and its history is removed. Pausing keeps the history.
        </ConfirmDialog>
      </div>
    </Dialog>
  );
}

// ───────────────────────────── form ─────────────────────────────
export function TaskForm({
  householdId,
  role,
  coordination,
  task,
  members,
  pets,
  sitterAccessId,
  onSaved,
}: {
  householdId: string;
  role: HouseholdRole;
  coordination: boolean;
  task?: CareTaskDto;
  members: MemberOption[];
  pets: PetOption[];
  /** When set, the task belongs to a sitter window (and the sitter is the default assignee). */
  sitterAccessId?: string;
  onSaved: (t: CareTaskDto) => void;
}) {
  const rule = task ? parseRRule(task.rrule) : null;
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(task?.startDate ?? today);
  const [allDay, setAllDay] = useState(task ? task.time === null : false);
  const [recurrence, setRecurrence] = useState<RecurrenceValue>(
    rule
      ? {
          freq: rule.freq,
          interval: rule.interval,
          byWeekday: rule.byWeekday,
          until: rule.until ?? null,
        }
      : { freq: 'daily', interval: 1, until: null },
  );
  const [lead, setLead] = useState<number[]>(task?.leadMinutes ?? [0]);
  const [assignees, setAssignees] = useState<string[]>(
    task?.assignees.map((a) => a.memberId) ?? [],
  );
  const editablePets = pets.filter((p) => p.canEdit);
  const canHousehold = role === 'owner' || role === 'family';
  const assignable = members.filter(
    (m) => m.role !== 'sitter' || sitterAccessId || task?.sitterAccessId,
  );
  const { submit, pending, fieldErrors, formError } = useSubmit(
    task ? null : careTaskCreateSchema,
    (input: Record<string, unknown>) =>
      task
        ? apiFetch<CareTaskDto>(`/care-tasks/${task.id}`, { method: 'PATCH', body: input })
        : apiFetch<CareTaskDto>('/care-tasks', { body: { ...input, householdId, sitterAccessId } }),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const r = await submit({
          petId: String(f.get('petId') ?? '') || null,
          taskType: String(f.get('taskType') ?? 'custom'),
          title: String(f.get('title') ?? ''),
          instructions: String(f.get('instructions') ?? '').trim() || null,
          notes: String(f.get('notes') ?? '').trim() || null,
          startDate: date,
          time: allDay ? null : String(f.get('time') ?? '09:00'),
          recurrence,
          untilDate: String(f.get('untilDate') ?? '') || null,
          leadMinutes: lead,
          requiresPhotoProof: f.get('requiresPhotoProof') === 'on',
          remind: f.get('remind') === 'on',
          assigneeMemberIds: assignees,
        });
        if (r) onSaved(r);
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
      <TextField
        label="What needs doing"
        name="title"
        defaultValue={task?.title}
        placeholder="e.g. Breakfast"
        error={fieldErrors.title}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Kind" name="taskType" defaultValue={task?.taskType ?? 'feeding'}>
          {TASK_TYPES.map((t) => (
            <option key={t} value={t}>
              {TASK_TYPE_LABEL[t]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="For"
          name="petId"
          defaultValue={task ? (task.petId ?? '') : (editablePets[0]?.id ?? '')}
          error={fieldErrors.petId}
        >
          {canHousehold && <option value="">The whole household</option>}
          {editablePets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      </div>
      <TextAreaField
        label="How to do it (optional)"
        name="instructions"
        rows={3}
        defaultValue={task?.instructions ?? ''}
        placeholder="e.g. One cup of kibble, add the joint supplement, fresh water."
        error={fieldErrors.instructions}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Starts"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={fieldErrors.startDate}
        />
        {!allDay && (
          <TextField
            label="Time"
            name="time"
            type="time"
            defaultValue={task?.time ?? '09:00'}
            error={fieldErrors.time}
          />
        )}
        <TextField
          label="Ends (optional)"
          name="untilDate"
          type="date"
          defaultValue={task?.untilDate ?? ''}
          error={fieldErrors.untilDate}
        />
      </div>
      <CheckboxField
        label="No set time (any time that day)"
        checked={allDay}
        onChange={(e) => setAllDay(e.target.checked)}
      />
      <RecurrencePicker
        value={recurrence}
        onChange={setRecurrence}
        startDate={date}
        error={fieldErrors.recurrence}
      />
      <fieldset className="flex flex-col gap-2 rounded-lg border border-line p-3.5">
        <legend className="px-1 text-sm font-semibold text-ink">Who does it</legend>
        {!coordination && !sitterAccessId && (
          <p className="text-sm text-warning">
            Assigning tasks to people is part of the Family plan.{' '}
            <Link href="/settings/subscription" className="font-semibold underline">
              See plans
            </Link>
          </p>
        )}
        {assignable.map((m) => (
          <CheckboxField
            key={m.id}
            label={`${m.name}${m.isYou ? ' (you)' : ''}${m.role === 'sitter' ? ' — sitter' : ''}`}
            checked={assignees.includes(m.id)}
            onChange={(e) =>
              setAssignees((a) => (e.target.checked ? [...a, m.id] : a.filter((x) => x !== m.id)))
            }
          />
        ))}
        {fieldErrors.assigneeMemberIds && (
          <p className="text-sm font-medium text-danger">{fieldErrors.assigneeMemberIds}</p>
        )}
      </fieldset>
      <CheckboxField
        name="remind"
        label="Send a reminder to whoever is assigned"
        defaultChecked={task?.remind ?? true}
      />
      <LeadPicker value={lead} onChange={setLead} label="Remind" choices={[0, 15, 30, 60]} />
      <CheckboxField
        name="requiresPhotoProof"
        label="Ask for a photo when it’s marked done"
        defaultChecked={task?.requiresPhotoProof ?? false}
      />
      <TextAreaField
        label="Notes (optional)"
        name="notes"
        rows={2}
        defaultValue={task?.notes ?? ''}
        error={fieldErrors.notes}
      />
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {task ? 'Save changes' : 'Add task'}
        </Button>
      </div>
    </form>
  );
}
