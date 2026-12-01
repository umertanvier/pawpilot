import 'server-only';
import {
  AppError,
  CHECKLIST_TEMPLATES,
  CHECKLIST_VERSION,
  LIFE_STAGE_LABEL,
  LIFE_STAGE_SPECIES,
  suggestLifeStage,
  type ChecklistDto,
  type ChecklistItemDto,
  type LifeStage,
  type checklistCustomItemSchema,
  type checklistItemUpdateSchema,
  type checklistReminderSchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser, type Tx } from '../db';
import { audit } from './audit';
import { getPet } from './pets';
import { saveReminder } from './reminders';

/**
 * Life-stage checklists (M20): organizing prompts from a template, ticked off by the household.
 * They never set vaccine or treatment schedules; a reminder is only ever a date the person picks.
 */

type ItemRow = {
  id: string;
  template_key: string | null;
  title: string;
  description: string | null;
  category: string;
  completed_at: Date | null;
  completed_by_name: string | null;
  hidden_at: Date | null;
  note: string | null;
  reminder_date: string | null;
};
type ListRow = {
  id: string;
  pet_id: string;
  pet_name: string;
  life_stage: LifeStage;
  created_at: Date;
  can_edit: boolean;
};

async function loadChecklist(tx: Tx, l: ListRow): Promise<ChecklistDto> {
  const rows = await tx<ItemRow[]>`
    select i.id, i.template_key, i.title, i.description, i.category, i.completed_at, i.hidden_at, i.note,
           coalesce(nullif(p.display_name, ''), nullif(p.full_name, '')) as completed_by_name,
           (select r.start_date::text from public.reminders r where r.id = i.reminder_id and r.active) as reminder_date
      from public.checklist_items i left join public.profiles p on p.id = i.completed_by
     where i.checklist_id = ${l.id} order by i.sort_order, i.created_at`;
  const items: ChecklistItemDto[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    custom: !r.template_key,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    completedByName: r.completed_by_name,
    hidden: Boolean(r.hidden_at),
    note: r.note,
    reminderDate: r.reminder_date,
  }));
  const shown = items.filter((i) => !i.hidden);
  return {
    id: l.id,
    petId: l.pet_id,
    petName: l.pet_name,
    lifeStage: l.life_stage,
    label: LIFE_STAGE_LABEL[l.life_stage],
    items,
    progress: {
      done: shown.filter((i) => i.completedAt).length,
      total: shown.length,
      hidden: items.length - shown.length,
    },
    canEdit: l.can_edit,
    createdAt: new Date(l.created_at).toISOString(),
  };
}

const LIST_SQL = (tx: Tx) => tx`
  select c.id, c.pet_id, p.name as pet_name, c.life_stage, c.created_at,
         public.pp_has_pet_perm(c.pet_id, 'edit_records') as can_edit
    from public.life_stage_checklists c join public.pets p on p.id = c.pet_id`;

export async function listChecklists(
  ctx: AuthContext,
  petId: string,
): Promise<{
  checklists: ChecklistDto[];
  suggested: LifeStage | null;
  available: LifeStage[];
  canEdit: boolean;
}> {
  const pet = await getPet(ctx, petId);
  const lists = await withUser(ctx, async (tx) => {
    const rows = await tx<
      ListRow[]
    >`${LIST_SQL(tx)} where c.pet_id = ${petId} order by c.created_at desc`;
    return Promise.all(rows.map((r) => loadChecklist(tx, r)));
  });
  const birth = pet.dateOfBirth ?? pet.estimatedBirthMonth;
  const ageMonths = birth
    ? Math.max(
        0,
        Math.floor((now().getTime() - Date.parse(`${birth}T00:00:00Z`)) / (30.44 * 86_400_000)),
      )
    : null;
  const available = (Object.keys(LIFE_STAGE_SPECIES) as LifeStage[]).filter(
    (s) => LIFE_STAGE_SPECIES[s] === pet.species && !lists.some((l) => l.lifeStage === s),
  );
  return {
    checklists: lists,
    suggested: suggestLifeStage(pet.species, ageMonths),
    available,
    canEdit: pet.permissions.editRecords,
  };
}

export async function getChecklist(ctx: AuthContext, id: string): Promise<ChecklistDto> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<ListRow[]>`${LIST_SQL(tx)} where c.id = ${id}`;
    if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that checklist.');
    return loadChecklist(tx, r);
  });
}

export async function createChecklist(
  ctx: AuthContext,
  petId: string,
  stage: LifeStage,
): Promise<ChecklistDto> {
  const pet = await getPet(ctx, petId);
  if (!pet.permissions.editRecords)
    throw new AppError(
      'FORBIDDEN',
      'Starting a checklist needs permission to add records for this pet.',
    );
  if (LIFE_STAGE_SPECIES[stage] !== pet.species)
    throw new AppError(
      'VALIDATION_FAILED',
      `The ${LIFE_STAGE_LABEL[stage].toLowerCase()} checklist is for ${LIFE_STAGE_SPECIES[stage]}s.`,
    );
  const id = await withUser(ctx, async (tx) => {
    const [exists] =
      await tx`select 1 from public.life_stage_checklists where pet_id = ${petId} and life_stage = ${stage}`;
    if (exists)
      throw new AppError(
        'CONFLICT',
        `${pet.name} already has the ${LIFE_STAGE_LABEL[stage].toLowerCase()} checklist.`,
      );
    const [c] = await tx<{ id: string }[]>`
      insert into public.life_stage_checklists (household_id, pet_id, life_stage, template_version, created_by)
      values (${pet.householdId}, ${petId}, ${stage}, ${CHECKLIST_VERSION}, ${ctx.userId}) returning id`;
    const items = CHECKLIST_TEMPLATES[stage].map((t, i) => ({
      household_id: pet.householdId,
      checklist_id: c!.id,
      template_key: t.key,
      title: t.title,
      description: t.description,
      category: t.category,
      sort_order: (i + 1) * 10,
    }));
    await tx`insert into public.checklist_items ${tx(items)}`;
    await audit(tx, pet.householdId, 'checklist.created', 'checklist', c!.id, petId, {
      life_stage: stage,
    });
    return c!.id;
  });
  return getChecklist(ctx, id);
}

export async function deleteChecklist(ctx: AuthContext, id: string): Promise<void> {
  const cl = await getChecklist(ctx, id);
  if (!cl.canEdit)
    throw new AppError(
      'FORBIDDEN',
      'Removing a checklist needs permission to add records for this pet.',
    );
  await withUser(ctx, async (tx) => {
    await tx`delete from public.reminders where id in (select reminder_id from public.checklist_items where checklist_id = ${id} and reminder_id is not null)`;
    const [r] = await tx<
      { household_id: string }[]
    >`delete from public.life_stage_checklists where id = ${id} returning household_id`;
    if (r)
      await audit(tx, r.household_id, 'checklist.deleted', 'checklist', id, cl.petId, {
        life_stage: cl.lifeStage,
      });
  });
}

async function itemContext(ctx: AuthContext, itemId: string) {
  const [x] = await withUser(
    ctx,
    (tx) => tx<
      {
        checklist_id: string;
        pet_id: string;
        household_id: string;
        title: string;
        reminder_id: string | null;
        can_edit: boolean;
        can_tick: boolean;
      }[]
    >`
      select i.checklist_id, c.pet_id, c.household_id, i.title, i.reminder_id,
             public.pp_has_pet_perm(c.pet_id, 'edit_records') as can_edit,
             public.pp_has_pet_perm(c.pet_id, 'complete_tasks') as can_tick
        from public.checklist_items i join public.life_stage_checklists c on c.id = i.checklist_id where i.id = ${itemId}`,
  );
  if (!x) throw new AppError('NOT_FOUND', 'We couldn’t find that checklist item.');
  return x;
}

export async function addCustomItem(
  ctx: AuthContext,
  checklistId: string,
  input: z.output<typeof checklistCustomItemSchema>,
): Promise<ChecklistDto> {
  const cl = await getChecklist(ctx, checklistId);
  if (!cl.canEdit)
    throw new AppError('FORBIDDEN', 'Adding items needs permission to add records for this pet.');
  if (cl.items.length >= 60)
    throw new AppError('VALIDATION_FAILED', 'A checklist can have up to 60 items.');
  await withUser(
    ctx,
    (tx) => tx`
      insert into public.checklist_items (household_id, checklist_id, title, description, category, sort_order)
      select household_id, id, ${input.title}, ${input.description}, 'custom',
             coalesce((select max(sort_order) from public.checklist_items where checklist_id = ${checklistId}), 0) + 10
        from public.life_stage_checklists where id = ${checklistId}`,
  );
  return getChecklist(ctx, checklistId);
}

export async function updateItem(
  ctx: AuthContext,
  itemId: string,
  patch: z.output<typeof checklistItemUpdateSchema>,
): Promise<ChecklistDto> {
  const x = await itemContext(ctx, itemId);
  if (patch.hidden !== undefined && !x.can_edit)
    throw new AppError('FORBIDDEN', 'Hiding items needs permission to add records for this pet.');
  if ((patch.completed !== undefined || patch.note !== undefined) && !x.can_edit && !x.can_tick)
    throw new AppError('FORBIDDEN', 'You can view this checklist but not tick items off.');
  await withUser(ctx, async (tx) => {
    const cols: Record<string, unknown> = {};
    if (patch.completed !== undefined) {
      cols.completed_at = patch.completed ? now() : null;
      cols.completed_by = patch.completed ? ctx.userId : null;
    }
    if (patch.hidden !== undefined) cols.hidden_at = patch.hidden ? now() : null;
    if (patch.note !== undefined) cols.note = patch.note;
    if (!Object.keys(cols).length) return;
    await tx`update public.checklist_items set ${tx(cols)} where id = ${itemId}`;
    // A finished item's reminder is no longer needed.
    if (patch.completed && x.reminder_id && x.can_edit)
      await tx`update public.reminders set active = false where id = ${x.reminder_id}`;
  });
  return getChecklist(ctx, x.checklist_id);
}

export async function deleteItem(ctx: AuthContext, itemId: string): Promise<ChecklistDto> {
  const x = await itemContext(ctx, itemId);
  if (!x.can_edit)
    throw new AppError('FORBIDDEN', 'Removing items needs permission to add records for this pet.');
  await withUser(ctx, async (tx) => {
    if (x.reminder_id) await tx`delete from public.reminders where id = ${x.reminder_id}`;
    await tx`delete from public.checklist_items where id = ${itemId}`;
  });
  return getChecklist(ctx, x.checklist_id);
}

/** A one-time reminder on the date (and time) the person picks. */
export async function setItemReminder(
  ctx: AuthContext,
  itemId: string,
  input: z.output<typeof checklistReminderSchema>,
): Promise<ChecklistDto> {
  const x = await itemContext(ctx, itemId);
  if (!x.can_edit)
    throw new AppError(
      'FORBIDDEN',
      'Setting reminders needs permission to add records for this pet.',
    );
  await withUser(ctx, async (tx) => {
    if (input.remove) {
      if (x.reminder_id) await tx`delete from public.reminders where id = ${x.reminder_id}`;
      return;
    }
    const [h] = await tx<
      { timezone: string }[]
    >`select timezone from public.households where id = ${x.household_id}`;
    const id = await saveReminder(tx, x.reminder_id, {
      householdId: x.household_id,
      petId: x.pet_id,
      sourceType: 'checklist_item',
      sourceId: itemId,
      category: 'checklist',
      title: x.title,
      body: 'From your life-stage checklist.',
      rrule: null,
      times: [input.time],
      startDate: input.date,
      untilDate: input.date,
      timezone: h!.timezone,
      leadMinutes: [0],
    });
    if (id !== x.reminder_id)
      await tx`update public.checklist_items set reminder_id = ${id} where id = ${itemId}`;
  });
  return getChecklist(ctx, x.checklist_id);
}
