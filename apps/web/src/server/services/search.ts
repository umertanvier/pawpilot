import 'server-only';
import {
  SEARCH_TYPES,
  interpretQuery,
  todayIn,
  type InterpretedQuery,
  type SearchResponseDto,
  type SearchResultDto,
  type SearchType,
  type searchQuerySchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { aiAvailable, aiProvider } from '../ai/provider';
import { logAiUsage } from '../ai/usage';
import { withUser, type Tx } from '../db';
import { env } from '../env';
import { moneyHousehold, requireFeature } from './money-common';

/**
 * Smart search (M21). Every query runs with the person's own database permissions (row-level
 * security), so results only ever include what they could open anyway — health details, documents,
 * expenses and insurance follow the per-pet permissions. "Everyday wording" is understood by a
 * deterministic parser (no AI, nothing leaves PawPilot).
 */

type Row = {
  id: string;
  title: string;
  body: string | null;
  pet_id: string | null;
  pet_name: string | null;
  d: string | null;
  extra: string | null;
};

const esc = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

function snippet(text: string | null, words: string[]): string | null {
  if (!text) return null;
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!words.length) return flat.slice(0, 140) || null;
  const lower = flat.toLowerCase();
  const at = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0), Infinity);
  if (at === Infinity) return flat.slice(0, 140) || null;
  const start = Math.max(0, at - 50);
  return `${start > 0 ? '…' : ''}${flat.slice(start, start + 150)}${start + 150 < flat.length ? '…' : ''}`;
}

/** Every word must appear in at least one of the fields. */
function matchAll(tx: Tx, fields: string[], words: string[]) {
  let f = tx``;
  for (const w of words) {
    const pat = `%${esc(w)}%`;
    let any = tx`false`;
    for (const col of fields) any = tx`${any} or ${tx.unsafe(col)} ilike ${pat}`;
    f = tx`${f} and (${any})`;
  }
  return f;
}

function dateRange(tx: Tx, col: string, from: string | null, to: string | null) {
  return tx`${from ? tx`and ${tx.unsafe(col)} >= ${from}` : tx``} ${to ? tx`and ${tx.unsafe(col)} <= ${to}` : tx``}`;
}

const DOC_TYPE_LABEL: Record<string, string> = {
  vet_invoice: 'Invoice',
  vet_estimate: 'Estimate',
  vaccination_certificate: 'Vaccination certificate',
  prescription: 'Prescription',
  discharge_summary: 'Discharge summary',
  lab_report: 'Lab report',
  blood_test: 'Blood test',
  insurance_policy_document: 'Insurance document',
  insurance_claim_document: 'Insurance claim document',
};

/**
 * A meaning vector for the search words — only when AI is set up, the person agreed to AI reading,
 * and their documents have vectors. Otherwise null (word matching still works).
 */
async function queryEmbedding(
  tx: Tx,
  userId: string,
  householdId: string,
  text: string,
): Promise<string | null> {
  if (!aiAvailable()) return null;
  const [x] = await tx<{ consent: boolean; vectors: boolean }[]>`
    select (select privacy_prefs->>'ai_processing_consent_at' is not null from public.profiles where id = ${userId}) as consent,
           exists (select 1 from public.document_chunks where embedding is not null) as vectors`;
  if (!x?.consent || !x.vectors) return null;
  try {
    const t = Date.now();
    const e = await aiProvider()!.embed([text], env.aiModelEmbedding);
    await logAiUsage({
      householdId,
      userId,
      feature: 'embedding',
      model: env.aiModelEmbedding,
      usage: e.usage,
      latencyMs: Date.now() - t,
      status: 'ok',
    });
    const v = e.vectors[0];
    return v ? `[${v.join(',')}]` : null;
  } catch {
    return null; // budget reached or the AI service is down: fall back to word matching
  }
}

export async function search(
  ctx: AuthContext,
  query: z.output<typeof searchQuerySchema>,
): Promise<SearchResponseDto> {
  return withUser(ctx, async (tx) => {
    const h = await moneyHousehold(tx, ctx);
    let interpreted: InterpretedQuery | null = null;
    if (query.natural && query.q) {
      await requireFeature(
        tx,
        h.id,
        'naturalLanguageSearch',
        'Searching in everyday words is part of the Plus and Family plans. Keyword search is free.',
      );
      const pets = await tx<
        { id: string; name: string; species: string }[]
      >`select id, name, species::text from public.pets where archived_at is null`;
      interpreted = interpretQuery(query.q, { pets, today: todayIn(h.timezone) });
    }
    const keywords = (interpreted ? interpreted.keywords : query.q).toLowerCase();
    const words = keywords
      .split(/\s+/)
      .filter((w) => w.length > 0)
      .slice(0, 8);
    const petIds = query.petId
      ? [query.petId]
      : interpreted?.petIds.length
        ? interpreted.petIds
        : null;
    const documentType = query.documentType ?? interpreted?.documentType ?? null;
    const from = query.from ?? interpreted?.from ?? null;
    const to = query.to ?? interpreted?.to ?? null;
    let types: SearchType[] = query.types?.length
      ? query.types
      : (interpreted?.types ?? [...SEARCH_TYPES]);
    if (documentType) types = types.filter((t) => t === 'document');
    if (!words.length && !petIds && !from && !to && !documentType && !interpreted?.types)
      return { results: [], interpreted };
    const pet = (col: string) => (petIds ? tx`and ${tx.unsafe(col)} = any(${petIds})` : tx``);
    const lim = query.limit;
    const out: SearchResultDto[] = [];
    const add = (
      type: SearchType,
      rows: Row[],
      link: (r: Row) => string,
      title?: (r: Row) => string,
    ) => {
      for (const r of rows)
        out.push({
          type,
          id: r.id,
          title: title ? title(r) : r.title,
          snippet: snippet(r.body, words),
          petId: r.pet_id,
          petName: r.pet_name,
          date: r.d,
          link: link(r),
        });
    };

    if (types.includes('pet') && !from && !to) {
      const rows = await tx<Row[]>`
        select p.id, p.name as title, concat_ws(' · ', p.breed, p.color, p.identifying_features) as body, p.id as pet_id, p.name as pet_name, null as d, null as extra
          from public.pets p where p.archived_at is null ${pet('p.id')}
          ${matchAll(tx, ['p.name', 'p.breed', 'p.color', 'p.identifying_features', 'p.microchip_number'], words)}
         order by p.name limit ${lim}`;
      add('pet', rows, (r) => `/pets/${r.id}`);
    }
    if (types.includes('document')) {
      const text = words.length ? words.join(' ') : null;
      const rows = await tx<Row[]>`
        select d.id, d.title, d.original_filename as body, d.pet_id, p.name as pet_name,
               coalesce(d.document_date, d.created_at::date)::text as d, d.document_type::text as extra
          from public.pet_documents d join public.pets p on p.id = d.pet_id
         where d.archived_at is null ${pet('d.pet_id')}
           ${documentType ? tx`and d.document_type = ${documentType}` : tx``}
           ${dateRange(tx, 'coalesce(d.document_date, d.created_at::date)', from, to)}
           ${
             text
               ? tx`and ((true ${matchAll(tx, ['d.title', 'd.original_filename', "array_to_string(d.category_tags, ' ')", 'd.document_type::text'], words)})
                        or d.search_tsv @@ plainto_tsquery('english', ${text})
                        or exists (select 1 from public.document_chunks c where c.document_id = d.id and c.search_tsv @@ plainto_tsquery('english', ${text})))`
               : tx``
           }
         order by coalesce(d.document_date, d.created_at::date) desc, d.created_at desc limit ${lim}`;
      add(
        'document',
        rows,
        (r) => `/inbox/${r.id}`,
        (r) =>
          r.extra &&
          DOC_TYPE_LABEL[r.extra] &&
          !r.title.toLowerCase().includes(DOC_TYPE_LABEL[r.extra]!.toLowerCase())
            ? `${r.title} (${DOC_TYPE_LABEL[r.extra]})`
            : r.title,
      );
      // Everyday-wording mode also looks for the meaning inside document text (any word, ranked;
      // by meaning too when AI reading is on and documents have been indexed).
      if (interpreted && text) {
        const embedding = await queryEmbedding(tx, ctx.userId, h.id, text);
        const hits = await tx<{ document_id: string; content: string }[]>`
          select document_id, content from public.pp_search_chunks(${text}, ${embedding}::extensions.vector, ${petIds?.length === 1 ? petIds[0]! : null}, 12)`;
        const seen = new Set(out.filter((o) => o.type === 'document').map((o) => o.id));
        const ids = [...new Set(hits.map((x) => x.document_id))].filter((id) => !seen.has(id));
        if (ids.length) {
          const more = await tx<Row[]>`
            select d.id, d.title, null as body, d.pet_id, p.name as pet_name,
                   coalesce(d.document_date, d.created_at::date)::text as d, d.document_type::text as extra
              from public.pet_documents d join public.pets p on p.id = d.pet_id
             where d.id = any(${ids}) and d.archived_at is null ${pet('d.pet_id')}
               ${documentType ? tx`and d.document_type = ${documentType}` : tx``}
               ${dateRange(tx, 'coalesce(d.document_date, d.created_at::date)', from, to)}`;
          for (const m of more) m.body = hits.find((x) => x.document_id === m.id)?.content ?? null;
          add('document', more, (r) => `/inbox/${r.id}`);
        }
      }
    }
    if (types.includes('health_record')) {
      const rows = await tx<Row[]>`
        select h.id, h.title, concat_ws(' — ', h.description, h.notes) as body, h.pet_id, p.name as pet_name, h.occurred_on::text as d, h.record_type::text as extra
          from public.health_records h join public.pets p on p.id = h.pet_id
         where true ${pet('h.pet_id')} ${dateRange(tx, 'h.occurred_on', from, to)}
           ${matchAll(tx, ['h.title', 'h.description', 'h.notes', 'h.record_type::text'], words)}
         order by h.occurred_on desc limit ${lim}`;
      add('health_record', rows, (r) => `/pets/${r.pet_id}/health?tab=timeline`);
    }
    if (types.includes('medication')) {
      const rows = await tx<Row[]>`
        select m.id, m.name as title, concat_ws(' — ', m.dosage_text, m.frequency_text, m.instructions, m.notes) as body, m.pet_id, p.name as pet_name,
               coalesce(m.start_date, m.created_at::date)::text as d, m.status::text as extra
          from public.medications m join public.pets p on p.id = m.pet_id
         where true ${pet('m.pet_id')} ${dateRange(tx, 'coalesce(m.start_date, m.created_at::date)', from, to)}
           ${matchAll(tx, ['m.name', 'm.dosage_text', 'm.instructions', 'm.notes', 'm.prescribing_vet_name'], words)}
         order by (m.status = 'active') desc, m.created_at desc limit ${lim}`;
      add('medication', rows, (r) => `/pets/${r.pet_id}/health/medications/${r.id}`);
    }
    if (types.includes('vaccination')) {
      const rows = await tx<Row[]>`
        select v.id, v.vaccine_name as title, concat_ws(' — ', case when v.next_due_on is not null then 'Next due ' || to_char(v.next_due_on, 'Mon DD, YYYY') end, v.notes) as body,
               v.pet_id, p.name as pet_name, v.administered_on::text as d, null as extra
          from public.vaccinations v join public.pets p on p.id = v.pet_id
         where true ${pet('v.pet_id')} ${dateRange(tx, 'v.administered_on', from, to)}
           ${matchAll(tx, ['v.vaccine_name', 'v.notes', 'v.lot_number'], words)}
         order by v.administered_on desc limit ${lim}`;
      add('vaccination', rows, (r) => `/pets/${r.pet_id}/health?tab=vaccinations`);
    }
    if (types.includes('appointment')) {
      const rows = await tx<Row[]>`
        select a.id, a.title, concat_ws(' — ', a.reason, a.location, a.notes) as body, a.pet_id, p.name as pet_name,
               (a.starts_at at time zone a.timezone)::date::text as d, null as extra
          from public.appointments a join public.pets p on p.id = a.pet_id
         where a.status <> 'cancelled' ${pet('a.pet_id')} ${dateRange(tx, '(a.starts_at at time zone a.timezone)::date', from, to)}
           ${matchAll(tx, ['a.title', 'a.reason', 'a.location', 'a.notes'], words)}
         order by a.starts_at desc limit ${lim}`;
      add('appointment', rows, (r) => `/calendar?date=${r.d}`);
    }
    if (types.includes('expense')) {
      const rows = await tx<Row[]>`
        select e.id, coalesce(nullif(e.description, ''), e.provider, c.name) as title,
               concat_ws(' — ', '$' || to_char(e.amount_cents / 100.0, 'FM999G999G990D00'), e.provider, e.payment_notes) as body,
               e.pet_id, p.name as pet_name, e.spent_on::text as d, null as extra
          from public.expenses e left join public.pets p on p.id = e.pet_id left join public.expense_categories c on c.id = e.category_id
         where true ${petIds ? tx`and e.pet_id = any(${petIds})` : tx``} ${dateRange(tx, 'e.spent_on', from, to)}
           ${matchAll(tx, ['e.description', 'e.provider', 'e.payment_notes', 'c.name'], words)}
         order by e.spent_on desc limit ${lim}`;
      add('expense', rows, (r) => `/wallet/expenses?q=${encodeURIComponent(r.title.slice(0, 60))}`);
    }
    if (types.includes('claim')) {
      const rows = await tx<Row[]>`
        select x.id, x.title, concat_ws(' — ', x.claim_reference, x.status::text, x.notes) as body, x.pet_id, p.name as pet_name,
               coalesce(x.claim_date, x.created_at::date)::text as d, null as extra
          from public.insurance_claims x join public.pets p on p.id = x.pet_id
         where true ${pet('x.pet_id')} ${dateRange(tx, 'coalesce(x.claim_date, x.created_at::date)', from, to)}
           ${matchAll(tx, ['x.title', 'x.claim_reference', 'x.notes'], words)}
         order by x.created_at desc limit ${lim}`;
      add('claim', rows, (r) => `/wallet/insurance?claim=${r.id}`);
    }
    if (types.includes('task')) {
      const rows = await tx<Row[]>`
        select t.id, t.title, concat_ws(' — ', t.instructions, t.notes) as body, t.pet_id, p.name as pet_name, t.start_date::text as d, null as extra
          from public.care_tasks t left join public.pets p on p.id = t.pet_id
         where t.active ${petIds ? tx`and t.pet_id = any(${petIds})` : tx``} ${dateRange(tx, 't.start_date', from, to)}
           ${matchAll(tx, ['t.title', 't.instructions', 't.notes'], words)}
         order by t.created_at desc limit ${lim}`;
      add('task', rows, (r) => `/family/tasks?task=${r.id}`);
    }
    if (types.includes('note') && words.length) {
      const rows = await tx<Row[]>`
        select p.id, 'Notes about ' || p.name as title, p.custom_notes as body, p.id as pet_id, p.name as pet_name, p.updated_at::date::text as d, null as extra
          from public.pets p where p.custom_notes is not null ${pet('p.id')} ${matchAll(tx, ['p.custom_notes'], words)}
        union all
        select c.pet_id, 'Checklist: ' || i.title, i.note, c.pet_id, p.name, i.updated_at::date::text, null
          from public.checklist_items i join public.life_stage_checklists c on c.id = i.checklist_id join public.pets p on p.id = c.pet_id
         where i.note is not null ${pet('c.pet_id')} ${matchAll(tx, ['i.note'], words)}
        limit ${lim}`;
      add('note', rows, (r) =>
        r.title.startsWith('Checklist: ') ? `/pets/${r.pet_id}/checklists` : `/pets/${r.pet_id}`,
      );
    }

    out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    let results = out.slice(0, lim);
    if (interpreted?.latestOnly && results.length) {
      const newest = results.find((r) => r.date) ?? results[0]!;
      results = [newest];
    }
    return { results, interpreted };
  });
}
