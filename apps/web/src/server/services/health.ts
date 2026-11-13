import 'server-only';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AppError,
  todayIn,
  HEALTH_RECORD_TYPE_LABEL,
  PROVENANCE_LABEL,
  formatDateUS,
  localParts,
  type HealthRecordDto,
  type HealthRecordType,
  type Provenance,
  type TimelineEntryDto,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type {
  healthRecordCreateSchema,
  healthRecordUpdateSchema,
  timelineQuerySchema,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withUser, type Tx } from '../db';

/** Health records & the unified health timeline (Module 6). */

type RecRow = {
  id: string;
  pet_id: string;
  record_type: HealthRecordType;
  occurred_on: string;
  title: string;
  description: string | null;
  notes: string | null;
  provider_contact_id: string | null;
  provider_name: string | null;
  provenance: Provenance;
  source_document_id: string | null;
  created_by_name: string | null;
  updated_by_name: string | null;
  created_at: Date;
  updated_at: Date;
  revisions: number;
};
const REC = (tx: Tx) => tx`
  select h.*, c.name as provider_name,
         coalesce(nullif(cb.display_name, ''), cb.full_name) as created_by_name,
         coalesce(nullif(ub.display_name, ''), ub.full_name) as updated_by_name,
         (select count(*)::int from public.health_record_revisions r where r.health_record_id = h.id) as revisions
    from public.health_records h
    left join public.contacts c on c.id = h.provider_contact_id
    left join public.profiles cb on cb.id = h.created_by
    left join public.profiles ub on ub.id = h.updated_by`;
const recDto = (r: RecRow): HealthRecordDto => ({
  id: r.id,
  petId: r.pet_id,
  recordType: r.record_type,
  occurredOn: r.occurred_on,
  title: r.title,
  description: r.description,
  notes: r.notes,
  providerContactId: r.provider_contact_id,
  providerName: r.provider_name,
  provenance: r.provenance,
  sourceDocumentId: r.source_document_id,
  createdBy: r.created_by_name,
  updatedBy: r.updated_by_name,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
  revisions: r.revisions,
});

export async function getHealthRecord(
  ctx: AuthContext,
  id: string,
): Promise<HealthRecordDto & { canEdit: boolean }> {
  return withUser(ctx, async (tx) => {
    const [r] = await tx<(RecRow & { can_edit: boolean })[]>`
      select * from (${REC(tx)} where h.id = ${id}) x, lateral (select public.pp_has_pet_perm(x.pet_id, 'edit_records') as can_edit) p`;
    if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that record.');
    return { ...recDto(r), canEdit: r.can_edit };
  });
}

export async function createHealthRecord(
  ctx: AuthContext,
  input: z.output<typeof healthRecordCreateSchema>,
  extra: { provenance?: Provenance } = {},
): Promise<HealthRecordDto> {
  const id = await withUser(ctx, async (tx) => {
    const [p] = await tx<{ household_id: string; ok: boolean }[]>`
      select household_id, public.pp_has_pet_perm(id, 'edit_records') as ok from public.pets where id = ${input.petId}`;
    if (!p)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { petId: 'Please choose one of your pets.' },
      });
    if (!p.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
    const id = crypto.randomUUID();
    await tx`insert into public.health_records ${tx({
      id,
      household_id: p.household_id,
      pet_id: input.petId,
      record_type: input.recordType,
      occurred_on: input.occurredOn,
      title: input.title,
      description: input.description ?? null,
      notes: input.notes ?? null,
      provider_contact_id: input.providerContactId ?? null,
      source_document_id: input.sourceDocumentId ?? null,
      provenance: extra.provenance ?? 'owner_entered',
    })}`;
    return id;
  });
  return getHealthRecord(ctx, id);
}

export async function updateHealthRecord(
  ctx: AuthContext,
  id: string,
  input: z.output<typeof healthRecordUpdateSchema>,
): Promise<HealthRecordDto> {
  await withUser(ctx, async (tx) => {
    const [r] = await tx<
      { ok: boolean }[]
    >`select public.pp_has_pet_perm(pet_id, 'edit_records') as ok from public.health_records where id = ${id}`;
    if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that record.');
    if (!r.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s records.');
    const map = {
      recordType: 'record_type',
      occurredOn: 'occurred_on',
      title: 'title',
      description: 'description',
      notes: 'notes',
      providerContactId: 'provider_contact_id',
      sourceDocumentId: 'source_document_id',
    } as const;
    const cols: Record<string, unknown> = {};
    for (const [k, c] of Object.entries(map))
      if ((input as Record<string, unknown>)[k] !== undefined)
        cols[c] = (input as Record<string, unknown>)[k];
    if (Object.keys(cols).length)
      await tx`update public.health_records set ${tx(cols)} where id = ${id}`;
  });
  return getHealthRecord(ctx, id);
}

export async function deleteHealthRecord(ctx: AuthContext, id: string) {
  await withUser(ctx, async (tx) => {
    const r = await tx`delete from public.health_records where id = ${id} returning id`;
    if (!r.length)
      throw new AppError('NOT_FOUND', 'That record was not found, or you can’t delete it.');
  });
}

export async function recordRevisions(ctx: AuthContext, id: string) {
  return withUser(ctx, async (tx) => {
    await getHealthRecordTx(tx, id);
    const rows = await tx<
      {
        id: string;
        changed_at: Date;
        changes: Record<string, { from: unknown; to: unknown }>;
        by: string | null;
      }[]
    >`
      select r.id, r.changed_at, r.changes, coalesce(nullif(p.display_name, ''), p.full_name) as by
        from public.health_record_revisions r left join public.profiles p on p.id = r.changed_by
       where r.health_record_id = ${id} order by r.changed_at desc`;
    return rows.map((r) => ({
      id: r.id,
      changedAt: new Date(r.changed_at).toISOString(),
      changedBy: r.by,
      changes: r.changes,
    }));
  });
}
async function getHealthRecordTx(tx: Tx, id: string) {
  const [r] = await tx<{ id: string }[]>`select id from public.health_records where id = ${id}`;
  if (!r) throw new AppError('NOT_FOUND', 'We couldn’t find that record.');
}

// ── Timeline ────────────────────────────────────────────────────────────────
/**
 * One chronological list across health records, vaccinations, medications, weights and completed
 * vet appointments — each labeled with where it came from (you, a confirmed document, …).
 * Runs with the person's permissions, so it only includes what they're allowed to see.
 */
export async function timeline(
  ctx: AuthContext,
  q: z.output<typeof timelineQuerySchema>,
): Promise<TimelineEntryDto[]> {
  return withUser(ctx, async (tx) => {
    const pet = q.petId ? tx`and x.pet_id = ${q.petId}` : tx``;
    const rows = await tx<
      {
        source: TimelineEntryDto['source'];
        id: string;
        pet_id: string;
        pet_name: string;
        record_type: HealthRecordType;
        date: string;
        title: string;
        detail: string | null;
        provenance: Provenance;
        source_document_id: string | null;
        created_by: string | null;
        updated_at: Date;
      }[]
    >`
      select x.*, p.name as pet_name, coalesce(nullif(pr.display_name, ''), pr.full_name) as created_by
        from (
          select 'record'::text as source, h.id, h.pet_id, h.record_type, h.occurred_on as date, h.title,
                 nullif(concat_ws(' — ', h.description, h.notes), '') as detail, h.provenance, h.source_document_id,
                 h.created_by as author, h.updated_at
            from public.health_records h
          union all
          select 'vaccination', v.id, v.pet_id, 'vaccination'::public.pp_health_record_type, v.administered_on, v.vaccine_name,
                 case when v.next_due_on is not null then 'Next due ' || to_char(v.next_due_on, 'Mon DD, YYYY') end,
                 v.provenance, v.source_document_id, v.created_by, v.updated_at
            from public.vaccinations v
          union all
          select 'medication', m.id, m.pet_id, 'medication'::public.pp_health_record_type, coalesce(m.start_date, m.created_at::date),
                 m.name || case when m.status <> 'active' then ' (stopped)' else '' end,
                 m.dosage_text || ' — ' || m.frequency_text, m.provenance, m.source_document_id, m.created_by, m.updated_at
            from public.medications m
          union all
          select 'weight', w.id, w.pet_id, 'weight'::public.pp_health_record_type, w.measured_on,
                 trim(trailing '.' from trim(trailing '0' from w.weight::text)) || ' ' || w.unit, w.notes, w.provenance,
                 w.source_document_id, w.created_by, w.updated_at
            from public.weight_measurements w
           where public.pp_has_pet_perm(w.pet_id, 'view_health')
          union all
          select 'appointment', a.id, a.pet_id, 'vet_visit'::public.pp_health_record_type, (a.starts_at at time zone a.timezone)::date,
                 a.title, nullif(concat_ws(' — ', a.reason, a.notes), ''), a.provenance, a.source_document_id, a.created_by, a.updated_at
            from public.appointments a
           where a.kind = 'vet' and a.status = 'completed' and public.pp_has_pet_perm(a.pet_id, 'view_health')
        ) x
        join public.pets p on p.id = x.pet_id
        left join public.profiles pr on pr.id = x.author
       where true ${pet}
         ${q.types?.length ? tx`and x.record_type::text = any(${q.types})` : tx``}
         ${q.provenance ? tx`and x.provenance = ${q.provenance}` : tx``}
         ${q.from ? tx`and x.date >= ${q.from}` : tx``}
         ${q.to ? tx`and x.date <= ${q.to}` : tx``}
         ${q.q ? tx`and (x.title ilike ${'%' + q.q.replace(/[\\%_]/g, (m) => '\\' + m) + '%'} or coalesce(x.detail, '') ilike ${'%' + q.q.replace(/[\\%_]/g, (m) => '\\' + m) + '%'})` : tx``}
       order by x.date desc, x.updated_at desc
       limit ${q.limit}`;
    return rows.map((r) => ({
      key: `${r.source}:${r.id}`,
      source: r.source,
      id: r.id,
      petId: r.pet_id,
      petName: r.pet_name,
      recordType: r.record_type,
      date: r.date,
      title: r.title,
      detail: r.detail,
      provenance: r.provenance,
      sourceDocumentId: r.source_document_id,
      createdBy: r.created_by,
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  });
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Neutralize spreadsheet formulas (CSV injection) and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Title, file name and time zone for a timeline export. */
export async function timelineTitle(
  ctx: AuthContext,
  petId?: string,
): Promise<{ title: string; fileStem: string; timezone: string; today: string }> {
  return withUser(ctx, async (tx) => {
    const [p] = petId
      ? await tx<{ name: string; timezone: string }[]>`
          select p.name, h.timezone from public.pets p join public.households h on h.id = p.household_id where p.id = ${petId}`
      : await tx<
          { name: string; timezone: string }[]
        >`select 'All pets' as name, timezone from public.profiles where id = ${ctx.userId}`;
    if (!p) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    const stem =
      p.name
        .replace(/[^A-Za-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'pet';
    return {
      title: `${p.name} — health timeline`,
      fileStem: stem,
      timezone: p.timezone,
      today: todayIn(p.timezone, now()),
    };
  });
}

export function timelineCsv(entries: TimelineEntryDto[]): string {
  const header = ['Date', 'Pet', 'Type', 'Title', 'Details', 'Source'];
  const lines = entries.map((e) =>
    [
      e.date,
      e.petName,
      HEALTH_RECORD_TYPE_LABEL[e.recordType],
      e.title,
      e.detail ?? '',
      PROVENANCE_LABEL[e.provenance],
    ]
      .map(csvCell)
      .join(','),
  );
  return '﻿' + [header.map(csvCell).join(','), ...lines].join('\r\n') + '\r\n';
}

/** A simple, printable PDF of the timeline (Phase 7 adds the full Health Passport). */
export async function timelinePdf(
  entries: TimelineEntryDto[],
  title: string,
  tz: string,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setProducer('PawPilot');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 612;
  const H = 792;
  const M = 50;
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const clean = (s: string) =>
    s.replace(
      /[^\x20-\x7e -ÿ]/g,
      (ch) => ({ '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"' })[ch] ?? '?',
    );
  const wrap = (text: string, size: number, f = font, width = W - 2 * M - 90) => {
    const words = clean(text).split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width && line) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  };
  const ensure = (h: number) => {
    if (y - h < M) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };
  page.drawText(clean(title), { x: M, y, size: 18, font: bold });
  y -= 22;
  page.drawText(
    clean(
      `Exported ${formatDateUS(localParts(new Date(), tz).date)} from PawPilot. Entries marked "Read by AI" were not confirmed.`,
    ),
    {
      x: M,
      y,
      size: 9,
      font,
      color: rgb(0.35, 0.35, 0.35),
    },
  );
  y -= 24;
  for (const e of entries) {
    const head = `${HEALTH_RECORD_TYPE_LABEL[e.recordType]}: ${e.title}`;
    const headLines = wrap(head, 11, bold);
    const detailLines = e.detail ? wrap(e.detail, 9) : [];
    ensure(16 + headLines.length * 14 + detailLines.length * 12);
    page.drawText(clean(formatDateUS(e.date)), { x: M, y, size: 10, font: bold });
    for (const [i, l] of headLines.entries())
      page.drawText(l, { x: M + 90, y: y - i * 14, size: 11, font: bold });
    y -= headLines.length * 14;
    for (const l of detailLines) {
      page.drawText(l, { x: M + 90, y, size: 9, font });
      y -= 12;
    }
    page.drawText(clean(`${e.petName} · ${PROVENANCE_LABEL[e.provenance]}`).replace('·', '-'), {
      x: M + 90,
      y,
      size: 8,
      font,
      color: rgb(0.4, 0.4, 0.4),
    });
    y -= 18;
  }
  if (!entries.length) page.drawText('No entries.', { x: M, y, size: 11, font });
  return pdf.save();
}
