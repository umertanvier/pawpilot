'use client';
import { BellRing, Eye, EyeOff, ListChecks, Plus, StickyNote, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  CHECKLIST_NOTICE,
  LIFE_STAGE_LABEL,
  formatDateUS,
  type ChecklistDto,
  type ChecklistItemDto,
  type LifeStage,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';

type Data = {
  checklists: ChecklistDto[];
  suggested: LifeStage | null;
  available: LifeStage[];
  canEdit: boolean;
};

const CATEGORY_LABEL: Record<string, string> = {
  vet: 'Vet',
  home: 'Home',
  records: 'Records',
  daily: 'Daily care',
  safety: 'Safety',
  custom: 'Your item',
};

export function ChecklistsPanel({
  petId,
  petName,
  initial,
  canTick,
  today,
}: {
  petId: string;
  petName: string;
  initial: Data;
  canTick: boolean;
  today: string;
}) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [noteFor, setNoteFor] = useState<ChecklistItemDto | null>(null);
  const [remindFor, setRemindFor] = useState<ChecklistItemDto | null>(null);
  const [removing, setRemoving] = useState<ChecklistDto | null>(null);
  const [stage, setStage] = useState<LifeStage | ''>(
    initial.suggested && initial.available.includes(initial.suggested)
      ? initial.suggested
      : (initial.available[0] ?? ''),
  );

  const reload = async () => setData(await apiFetch<Data>(`/pets/${petId}/checklists`));
  const replace = (c: ChecklistDto) =>
    setData((d) => ({ ...d, checklists: d.checklists.map((x) => (x.id === c.id ? c : x)) }));
  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  }
  const patchItem = (item: ChecklistItemDto, body: Record<string, unknown>) => {
    // Show the tick straight away; the server's answer (or a reload on error) settles it.
    if (typeof body.completed === 'boolean')
      setData((d) => ({
        ...d,
        checklists: d.checklists.map((c) => ({
          ...c,
          items: c.items.map((x) =>
            x.id === item.id
              ? { ...x, completedAt: body.completed ? new Date().toISOString() : null }
              : x,
          ),
        })),
      }));
    return act(item.id, async () => {
      try {
        replace(
          await apiFetch<ChecklistDto>(`/checklist-items/${item.id}`, { method: 'PATCH', body }),
        );
      } catch (e) {
        await reload().catch(() => {});
        throw e;
      }
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <Alert tone="info">{CHECKLIST_NOTICE}</Alert>
      {error && <Alert tone="danger">{error}</Alert>}
      {data.canEdit && data.available.length > 0 && (
        <Card>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (!stage) return;
              void act('new', async () => {
                await apiFetch(`/pets/${petId}/checklists`, { body: { lifeStage: stage } });
                await reload();
              });
            }}
          >
            <div className="flex-1">
              <SelectField
                label="Start a checklist"
                value={stage}
                onChange={(e) => setStage(e.target.value as LifeStage)}
                hint={
                  data.suggested
                    ? `Suggested for ${petName}’s age: ${LIFE_STAGE_LABEL[data.suggested]}`
                    : undefined
                }
              >
                {data.available.map((s) => (
                  <option key={s} value={s}>
                    {LIFE_STAGE_LABEL[s]}
                  </option>
                ))}
              </SelectField>
            </div>
            <Button
              type="submit"
              loading={busy === 'new'}
              icon={<Plus className="size-4" aria-hidden />}
            >
              Start checklist
            </Button>
          </form>
        </Card>
      )}
      {data.checklists.length === 0 && (
        <EmptyState icon={<ListChecks className="size-6" aria-hidden />} title="No checklists yet">
          {data.canEdit
            ? 'Choose a life stage above to get a list to work through.'
            : `When someone starts a checklist for ${petName}, it appears here.`}
        </EmptyState>
      )}
      {data.checklists.map((c) => {
        const items = c.items.filter((i) => showHidden || !i.hidden);
        const pct = c.progress.total ? Math.round((c.progress.done / c.progress.total) * 100) : 0;
        return (
          <Card key={c.id} aria-labelledby={`cl-${c.id}`}>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id={`cl-${c.id}`} className="text-lg font-bold tracking-tight text-ink">
                  {c.label} checklist
                </h2>
                <p className="text-[15px] text-muted">
                  {c.progress.done} of {c.progress.total} done
                  {c.progress.hidden > 0 && ` · ${c.progress.hidden} hidden`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {c.progress.hidden > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowHidden(!showHidden)}
                    icon={
                      showHidden ? (
                        <EyeOff className="size-4" aria-hidden />
                      ) : (
                        <Eye className="size-4" aria-hidden />
                      )
                    }
                  >
                    {showHidden ? 'Hide hidden items' : 'Show hidden items'}
                  </Button>
                )}
                {c.canEdit && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setRemoving(c)}
                    icon={<Trash2 className="size-4" aria-hidden />}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
            <div
              className="mb-4 h-2 overflow-hidden rounded-full bg-surface-muted"
              role="progressbar"
              aria-label={`${c.label} checklist progress`}
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            <ul className="flex flex-col divide-y divide-line">
              {items.map((i) => (
                <li
                  key={i.id}
                  className={`flex flex-col gap-1 py-3 ${i.hidden ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      id={`it-${i.id}`}
                      type="checkbox"
                      className="mt-1 size-5 shrink-0 accent-[var(--pp-primary)]"
                      checked={Boolean(i.completedAt)}
                      disabled={!canTick || i.hidden}
                      onChange={(e) => void patchItem(i, { completed: e.target.checked })}
                    />
                    <label htmlFor={`it-${i.id}`} className="min-w-0 flex-1">
                      <span
                        className={`block font-semibold ${i.completedAt ? 'text-muted line-through' : 'text-ink'}`}
                      >
                        {i.title}
                      </span>
                      {i.description && (
                        <span className="block text-[15px] text-muted">{i.description}</span>
                      )}
                      <span className="mt-0.5 block text-sm text-muted">
                        {CATEGORY_LABEL[i.category] ?? i.category}
                        {i.completedAt &&
                          ` · done ${formatDateUS(i.completedAt.slice(0, 10))}${i.completedByName ? ` by ${i.completedByName}` : ''}`}
                        {i.reminderDate &&
                          !i.completedAt &&
                          ` · reminder ${formatDateUS(i.reminderDate)}`}
                      </span>
                    </label>
                  </div>
                  {i.note && (
                    <p className="ml-8 rounded-md bg-surface-muted px-3 py-1.5 text-[15px]">
                      {i.note}
                    </p>
                  )}
                  <div className="ml-8 flex flex-wrap gap-1">
                    {canTick && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setNoteFor(i)}
                        icon={<StickyNote className="size-4" aria-hidden />}
                      >
                        {i.note ? 'Edit note' : 'Add note'}
                      </Button>
                    )}
                    {c.canEdit && !i.completedAt && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setRemindFor(i)}
                        icon={<BellRing className="size-4" aria-hidden />}
                      >
                        {i.reminderDate ? 'Change reminder' : 'Remind me'}
                      </Button>
                    )}
                    {c.canEdit && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void patchItem(i, { hidden: !i.hidden })}
                      >
                        {i.hidden ? 'Show' : 'Hide'}
                      </Button>
                    )}
                    {c.canEdit && i.custom && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void act(i.id, async () =>
                            replace(
                              await apiFetch<ChecklistDto>(`/checklist-items/${i.id}`, {
                                method: 'DELETE',
                              }),
                            ),
                          )
                        }
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {c.canEdit && (
              <form
                className="mt-4 flex items-end gap-2 border-t border-line pt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const title = String(new FormData(form).get('title') ?? '').trim();
                  if (!title) return;
                  void act(`add-${c.id}`, async () => {
                    replace(
                      await apiFetch<ChecklistDto>(`/checklists/${c.id}/items`, {
                        body: { title },
                      }),
                    );
                    form.reset();
                  });
                }}
              >
                <div className="flex-1">
                  <TextField
                    label="Add your own item"
                    name="title"
                    maxLength={160}
                    placeholder="Buy a travel crate"
                  />
                </div>
                <Button type="submit" variant="secondary" loading={busy === `add-${c.id}`}>
                  Add
                </Button>
              </form>
            )}
          </Card>
        );
      })}

      {noteFor && (
        <Dialog open title="Note" onClose={() => setNoteFor(null)} description={noteFor.title}>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const note = String(new FormData(e.currentTarget).get('note') ?? '');
              await patchItem(noteFor, { note });
              setNoteFor(null);
            }}
          >
            <TextAreaField
              label="Note"
              name="note"
              defaultValue={noteFor.note ?? ''}
              maxLength={1000}
              rows={4}
            />
            <div className="flex justify-end">
              <Button type="submit" loading={busy === noteFor.id}>
                Save note
              </Button>
            </div>
          </form>
        </Dialog>
      )}
      {remindFor && (
        <Dialog
          open
          title="Remind me"
          onClose={() => setRemindFor(null)}
          description={`A one-time reminder for “${remindFor.title}”. It shows in your calendar too.`}
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void act(remindFor.id, async () => {
                replace(
                  await apiFetch<ChecklistDto>(`/checklist-items/${remindFor.id}/reminder`, {
                    method: 'PUT',
                    body: { date: f.get('date'), time: f.get('time') || '09:00' },
                  }),
                );
                setRemindFor(null);
              });
            }}
          >
            <TextField
              label="Date"
              name="date"
              type="date"
              min={today}
              defaultValue={remindFor.reminderDate ?? ''}
              required
            />
            <TextField label="Time" name="time" type="time" defaultValue="09:00" />
            <div className="flex flex-wrap justify-between gap-2">
              {remindFor.reminderDate ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    void act(remindFor.id, async () => {
                      replace(
                        await apiFetch<ChecklistDto>(`/checklist-items/${remindFor.id}/reminder`, {
                          method: 'PUT',
                          body: { date: remindFor.reminderDate, remove: true },
                        }),
                      );
                      setRemindFor(null);
                    })
                  }
                >
                  Remove reminder
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" loading={busy === remindFor.id}>
                Save reminder
              </Button>
            </div>
          </form>
        </Dialog>
      )}
      <ConfirmDialog
        open={removing !== null}
        title={`Remove the ${removing?.label.toLowerCase() ?? ''} checklist?`}
        confirmLabel="Remove checklist"
        loading={busy === 'remove'}
        onClose={() => setRemoving(null)}
        onConfirm={() =>
          void act('remove', async () => {
            await apiFetch(`/checklists/${removing!.id}`, { method: 'DELETE' });
            setRemoving(null);
            await reload();
          })
        }
      >
        Ticks, notes and its reminders are removed. You can start it again later.
      </ConfirmDialog>
    </div>
  );
}
