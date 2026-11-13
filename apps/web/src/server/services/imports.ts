import 'server-only';
import { AppError, todayIn } from '@pawpilot/shared';
import {
  healthRecordCreateSchema,
  medicationCreateSchema,
  vaccinationCreateSchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser } from '../db';
import { createVaccination } from './care';
import { createHealthRecord } from './health';
import { createMedication } from './medications';

/**
 * "Ready to add" (Phase 3 → 4 hand-over, D-048): details a person confirmed from a document are
 * offered here so they become medications, vaccinations and health records — pre-filled, editable,
 * and labeled "from a document you confirmed".
 */

const HEALTH_KINDS = [
  'medication',
  'vaccination',
  'treatment',
  'follow_up',
  'lab_result',
  'condition',
] as const;
export type ReadyKind = (typeof HEALTH_KINDS)[number];

export interface ReadyItemDto {
  id: string;
  kind: ReadyKind;
  petId: string;
  petName: string;
  documentId: string | null;
  documentTitle: string | null;
  documentDate: string | null;
  suggestion: Record<string, string | number | null>;
  createdAt: string;
}

type Val = { value?: string; normalized?: string | number | null };
const v = (d: Record<string, unknown>, k: string): string | null =>
  ((d[k] as Val | undefined)?.value ?? null) || null;
const n = (d: Record<string, unknown>, k: string): string | number | null =>
  (d[k] as Val | undefined)?.normalized ?? null;

function suggest(
  kind: ReadyKind,
  d: Record<string, unknown>,
  docDate: string | null,
): Record<string, string | number | null> {
  switch (kind) {
    case 'medication': {
      const refills = v(d, 'refills');
      return {
        name: [v(d, 'name'), v(d, 'strength')].filter(Boolean).join(' ') || null,
        dosageText: v(d, 'dosage'),
        frequencyText: v(d, 'frequency'),
        instructions: [v(d, 'instructions'), v(d, 'route')].filter(Boolean).join(' — ') || null,
        startDate: (n(d, 'start_date') as string) ?? null,
        endDate: (n(d, 'end_date') as string) ?? null,
        refillQuantity: v(d, 'quantity'),
        refillsRemaining: refills && /^\d{1,2}$/.test(refills) ? Number(refills) : null,
      };
    }
    case 'vaccination':
      return {
        vaccineName: v(d, 'name'),
        administeredOn: (n(d, 'date_given') as string) ?? docDate,
        nextDueOn: (n(d, 'next_due_date') as string) ?? null,
        lotNumber: v(d, 'lot_number'),
      };
    case 'treatment':
      return {
        recordType: 'treatment',
        title: v(d, 'description'),
        occurredOn: (n(d, 'date') as string) ?? docDate,
        description: null,
      };
    case 'follow_up':
      return {
        recordType: 'follow_up',
        title: (v(d, 'instruction') ?? 'Follow-up').slice(0, 200),
        occurredOn: docDate,
        description: [v(d, 'instruction'), v(d, 'due_date') ? `Due: ${v(d, 'due_date')}` : null]
          .filter(Boolean)
          .join('\n'),
      };
    case 'lab_result':
      return {
        recordType: 'lab_report',
        title: `Lab result: ${v(d, 'test') ?? 'test'}`,
        occurredOn: docDate,
        description: [
          v(d, 'result'),
          v(d, 'reference_range') ? `Normal range: ${v(d, 'reference_range')}` : null,
          v(d, 'flag') ? `Flag: ${v(d, 'flag')}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
      };
    case 'condition':
      return {
        recordType: 'other',
        title: `Condition noted: ${v(d, 'condition') ?? ''}`.slice(0, 200),
        occurredOn: docDate,
        description: 'As written on the document.',
      };
  }
}

export async function listReadyToAdd(ctx: AuthContext, petId?: string): Promise<ReadyItemDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<
      {
        id: string;
        kind: ReadyKind;
        pet_id: string;
        pet_name: string;
        document_id: string | null;
        title: string | null;
        document_date: string | null;
        data: Record<string, unknown>;
        created_at: Date;
      }[]
    >`
      select ci.id, ci.kind, ci.pet_id, p.name as pet_name, ci.document_id, d.title, d.document_date, ci.data, ci.created_at
        from public.confirmed_items ci
        join public.pets p on p.id = ci.pet_id
        left join public.pet_documents d on d.id = ci.document_id
       where ci.status = 'awaiting_feature' and ci.kind = any(${[...HEALTH_KINDS]})
         and public.pp_has_pet_perm(ci.pet_id, 'edit_records')
         ${petId ? tx`and ci.pet_id = ${petId}` : tx``}
       order by ci.created_at desc`;
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      petId: r.pet_id,
      petName: r.pet_name,
      documentId: r.document_id,
      documentTitle: r.title,
      documentDate: r.document_date,
      suggestion: suggest(r.kind, r.data, r.document_date),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  });
}

async function loadItem(ctx: AuthContext, id: string) {
  const items = await listReadyToAdd(ctx);
  const item = items.find((i) => i.id === id);
  if (!item) throw new AppError('NOT_FOUND', 'That item was already added or dismissed.');
  return item;
}

async function markApplied(id: string, table: string, appliedId: string) {
  await withService(
    (
      tx,
    ) => tx`update public.confirmed_items set status = 'applied', applied_table = ${table}, applied_id = ${appliedId}
                where id = ${id} and status = 'awaiting_feature'`,
  );
}

/** Add a confirmed detail to its section. `fields` are the (possibly edited) values from the form. */
export async function addReadyItem(
  ctx: AuthContext,
  id: string,
  fields: Record<string, unknown>,
): Promise<{ table: string; id: string }> {
  const item = await loadItem(ctx, id);
  const merged = { ...item.suggestion, ...fields, petId: item.petId };
  const docId = item.documentId;
  if (item.kind === 'medication') {
    const input = medicationCreateSchema.parse({ ...merged, prescriptionDocumentId: docId });
    const m = await createMedication(ctx, input, {
      provenance: 'document_confirmed',
      sourceDocumentId: docId,
    });
    await markApplied(id, 'medications', m.id);
    return { table: 'medications', id: m.id };
  }
  if (item.kind === 'vaccination') {
    const input = vaccinationCreateSchema.parse({ ...merged, sourceDocumentId: docId });
    const sameDue = (input.nextDueOn ?? null) === (item.suggestion.nextDueOn ?? null);
    const v = await createVaccination(ctx, input, {
      provenance: 'document_confirmed',
      nextDueProvenance: sameDue ? 'document_confirmed' : 'owner_entered',
    });
    await markApplied(id, 'vaccinations', v.id);
    return { table: 'vaccinations', id: v.id };
  }
  const input = healthRecordCreateSchema.parse({
    occurredOn: todayIn('America/New_York', now()),
    ...merged,
    sourceDocumentId: docId,
  });
  const r = await createHealthRecord(ctx, input, { provenance: 'document_confirmed' });
  await markApplied(id, 'health_records', r.id);
  return { table: 'health_records', id: r.id };
}

export async function dismissReadyItem(ctx: AuthContext, id: string) {
  await loadItem(ctx, id);
  await withService(
    (tx) =>
      tx`update public.confirmed_items set status = 'dismissed' where id = ${id} and status = 'awaiting_feature'`,
  );
}
