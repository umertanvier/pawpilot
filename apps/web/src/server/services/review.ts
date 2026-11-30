import 'server-only';
import {
  AppError,
  DATE_FIELDS,
  DOCUMENT_TYPES,
  LIST_ITEM_FIELDS,
  LIST_KINDS,
  MONEY_FIELDS,
  parseDocumentDate,
  parseMoney,
  parseWeight,
  todayIn,
  type DocumentDto,
  type DocumentType,
  type ExtractedField,
  type ListKind,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { reviewSubmitSchema } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { withUser } from '../db';
import { audit } from './audit';
import { getDocument, latestExtraction } from './documents';

/**
 * Review & confirm (Module 4). Only details a person explicitly confirms or corrects are saved;
 * anything left undecided stays an unconfirmed AI suggestion (never silently promoted).
 */

type Final = {
  value: string;
  normalized: string | number | null;
  page: number | null;
  corrected: boolean;
};

const ITEM_KIND: Record<ListKind, string> = {
  medications: 'medication',
  vaccinations: 'vaccination',
  treatments: 'treatment',
  line_items: 'line_item',
  fees: 'line_item',
  follow_ups: 'follow_up',
  lab_results: 'lab_result',
  conditions: 'condition',
};

function normalizeCorrection(key: string, value: string, path: string): string | number | null {
  if (DATE_FIELDS.has(key)) {
    const d = parseDocumentDate(value);
    if (!d)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { [path]: 'Please enter a date like 03/14/2026.' },
      });
    return d;
  }
  if (MONEY_FIELDS.has(key)) {
    const m = parseMoney(value);
    if (m == null)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { [path]: 'Please enter an amount like $45.00.' },
      });
    return m;
  }
  if (key === 'patient_weight') {
    const w = parseWeight(value);
    if (!w)
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { [path]: 'Please enter a weight like 62.4 lb.' },
      });
    return `${w.weight} ${w.unit}`;
  }
  return null;
}

const PHONE_RE = /^\+?[0-9 ()./-]{7,25}$/;

export async function submitReview(
  ctx: AuthContext,
  documentId: string,
  input: z.output<typeof reviewSubmitSchema>,
): Promise<DocumentDto> {
  await withUser(ctx, async (tx) => {
    const [doc] = await tx<
      {
        household_id: string;
        pet_id: string;
        status: string;
        ok: boolean;
        can_edit_pet: boolean;
        timezone: string;
      }[]
    >`
      select d.household_id, d.pet_id, d.status, public.pp_has_pet_perm(d.pet_id, 'manage_documents') as ok,
             public.pp_has_pet_perm(d.pet_id, 'edit_records') as can_edit_pet, h.timezone
        from public.pet_documents d join public.households h on h.id = d.household_id
       where d.id = ${documentId}`;
    if (!doc) throw new AppError('NOT_FOUND', 'We couldn’t find that document.');
    if (!doc.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to review this document.');
    if (doc.status !== 'review_required')
      throw new AppError(
        'CONFLICT',
        'This document isn’t waiting for review. Refresh the page to see its latest status.',
      );
    const ext = await latestExtraction(tx, documentId);
    if (!ext || ext.id !== input.extractionId)
      throw new AppError(
        'CONFLICT',
        'A newer reading of this document exists. Please refresh and review again.',
      );

    // ── Resolve each decision against what the AI actually produced ────────
    const fieldFinal = new Map<string, Final>();
    const itemFinal = new Map<string, Map<number, Map<string, Final>>>();
    let typeFinal: DocumentType | null = null;
    const seen = new Set<string>();

    for (const d of input.decisions) {
      if (seen.has(d.path))
        throw new AppError('VALIDATION_FAILED', `“${d.path}” was decided twice.`);
      seen.add(d.path);
      let original: ExtractedField | null = null;
      let key = '';
      if (d.path === 'type') {
        if (d.action === 'corrected') {
          if (!d.value || !DOCUMENT_TYPES.includes(d.value as DocumentType))
            throw new AppError('VALIDATION_FAILED', undefined, {
              fields: { type: 'Please choose a document type.' },
            });
          typeFinal = d.value as DocumentType;
        } else if (d.action === 'confirmed') typeFinal = ext.classifiedType;
        await tx`insert into public.extraction_review_events (household_id, document_id, extraction_id, field_path, action, previous_value, new_value, reviewer_id)
                 values (${doc.household_id}, ${documentId}, ${ext.id}, 'type', ${d.action},
                         ${tx.json(ext.classifiedType as never)}, ${tx.json((typeFinal ?? null) as never)}, ${ctx.userId})`;
        continue;
      }
      const fm = d.path.match(/^fields\.([a-z_]+)$/);
      const im = d.path.match(/^([a-z_]+)\.(\d{1,3})\.([a-z_]+)$/);
      if (fm) {
        key = fm[1]!;
        original = (ext.fields as Record<string, ExtractedField | undefined>)[key] ?? null;
      } else if (im && (LIST_KINDS as readonly string[]).includes(im[1]!)) {
        key = im[3]!;
        if (!LIST_ITEM_FIELDS[im[1] as ListKind].includes(key)) original = null;
        else original = ext.lists[im[1] as ListKind]?.[Number(im[2])]?.[key] ?? null;
      }
      if (!original && d.action !== 'corrected')
        throw new AppError('VALIDATION_FAILED', `There is nothing at “${d.path}” to review.`);
      if (
        !fm &&
        !(
          im &&
          (LIST_KINDS as readonly string[]).includes(im[1]!) &&
          LIST_ITEM_FIELDS[im[1] as ListKind].includes(key)
        )
      )
        throw new AppError('VALIDATION_FAILED', `There is nothing at “${d.path}” to review.`);

      let final: Final | null = null;
      if (d.action === 'confirmed') {
        final = {
          value: original!.value!,
          normalized: original!.normalized,
          page: original!.page,
          corrected: false,
        };
      } else if (d.action === 'corrected') {
        const v = (d.value ?? '').trim();
        if (!v)
          throw new AppError('VALIDATION_FAILED', undefined, {
            fields: { [d.path]: 'Enter the correct value, or choose “Remove”.' },
          });
        final = {
          value: v,
          normalized: normalizeCorrection(key, v, d.path),
          page: original?.page ?? null,
          corrected: true,
        };
      }
      await tx`insert into public.extraction_review_events (household_id, document_id, extraction_id, field_path, action, previous_value, new_value, reviewer_id)
               values (${doc.household_id}, ${documentId}, ${ext.id}, ${d.path}, ${d.action},
                       ${tx.json((original ? { value: original.value, normalized: original.normalized } : null) as never)},
                       ${tx.json((final ? { value: final.value, normalized: final.normalized } : null) as never)}, ${ctx.userId})`;
      if (!final) continue;
      if (fm) fieldFinal.set(key, final);
      else {
        const kind = im![1]!;
        const idx = Number(im![2]);
        if (!itemFinal.has(kind)) itemFinal.set(kind, new Map());
        const items = itemFinal.get(kind)!;
        if (!items.has(idx)) items.set(idx, new Map());
        items.get(idx)!.set(key, final);
      }
    }

    // Replace details saved from an earlier review of this document that were never used.
    await tx`update public.confirmed_items set status = 'dismissed'
              where document_id = ${documentId} and status = 'awaiting_feature'`;

    const save = async (
      kind: string,
      data: Record<string, unknown>,
      status: 'applied' | 'awaiting_feature',
      applied?: { table: string; id: string },
    ) => {
      await tx`insert into public.confirmed_items (household_id, pet_id, document_id, extraction_id, kind, data, status, applied_table, applied_id)
               values (${doc.household_id}, ${doc.pet_id}, ${documentId}, ${ext.id}, ${kind}, ${tx.json(data as never)},
                       ${status}, ${applied?.table ?? null}, ${applied?.id ?? null})`;
    };
    const plain = (m: Map<string, Final>) =>
      Object.fromEntries(
        [...m.entries()].map(([k, f]) => [
          k,
          { value: f.value, normalized: f.normalized, page: f.page, corrected: f.corrected },
        ]),
      );
    const pick = (...keys: string[]) => {
      const m = new Map<string, Final>();
      for (const k of keys) if (fieldFinal.has(k)) m.set(k, fieldFinal.get(k)!);
      return m;
    };

    // Document facts → the document itself.
    const docDate = (fieldFinal.get('document_date')?.normalized ??
      fieldFinal.get('visit_date')?.normalized ??
      null) as string | null;
    const facts = pick('document_date', 'visit_date', 'provider_name', 'clinic_name');
    const docUpdate: Record<string, unknown> = {};
    if (typeFinal) {
      docUpdate.document_type = typeFinal;
      docUpdate.type_confirmed = true;
    }
    if (docDate) docUpdate.document_date = docDate;
    if (typeFinal || facts.size)
      await save(
        'document_facts',
        { ...plain(facts), ...(typeFinal ? { documentType: typeFinal } : {}) },
        'applied',
        { table: 'pet_documents', id: documentId },
      );

    // Clinic → household contacts (only when the person chose to).
    if (input.clinic.action === 'link') {
      if (!input.clinic.contactId)
        throw new AppError('VALIDATION_FAILED', undefined, {
          fields: { clinic: 'Choose a contact.' },
        });
      docUpdate.clinic_contact_id = input.clinic.contactId;
    } else if (input.clinic.action === 'create') {
      const name = fieldFinal.get('clinic_name')?.value;
      if (!name)
        throw new AppError('VALIDATION_FAILED', undefined, {
          fields: { clinic: 'Confirm the clinic name first.' },
        });
      const phone = fieldFinal.get('clinic_phone')?.value;
      const address = fieldFinal.get('clinic_address')?.value;
      const contactId = crypto.randomUUID();
      await tx`insert into public.contacts (id, household_id, kind, name, phone, address, notes)
               values (${contactId}, ${doc.household_id}, 'vet_clinic', ${name.slice(0, 120)},
                       ${phone && PHONE_RE.test(phone) ? phone : null}, ${address?.slice(0, 300) ?? null},
                       'Added from a confirmed document')`;
      docUpdate.clinic_contact_id = contactId;
      await save(
        'clinic',
        plain(pick('clinic_name', 'clinic_phone', 'clinic_address')),
        'applied',
        { table: 'contacts', id: contactId },
      );
    }

    // Weight → weight history (if the person may edit the pet's records).
    const w = fieldFinal.get('patient_weight');
    if (w) {
      const parsed = parseWeight(w.value);
      if (parsed && input.addWeight && doc.can_edit_pet) {
        const weightId = crypto.randomUUID();
        const measuredOn =
          (fieldFinal.get('visit_date')?.normalized as string | undefined) ??
          docDate ??
          todayIn(doc.timezone);
        await tx`insert into public.weight_measurements (id, household_id, pet_id, measured_on, weight, unit, provenance, source_document_id, notes)
                 values (${weightId}, ${doc.household_id}, ${doc.pet_id}, ${measuredOn}, ${parsed.weight}, ${parsed.unit},
                         'document_confirmed', ${documentId}, 'From a confirmed document')`;
        await save('weight', plain(pick('patient_weight')), 'applied', {
          table: 'weight_measurements',
          id: weightId,
        });
      } else if (parsed) {
        await save('weight', plain(pick('patient_weight')), 'awaiting_feature');
      }
    }

    // Money and insurance → kept until Pet Wallet ships (Phase 6).
    const totals = pick(
      'subtotal',
      'tax',
      'discount',
      'total',
      'amount_paid',
      'balance_due',
      'payment_terms',
      'exclusions',
    );
    if (totals.size) await save('invoice_totals', plain(totals), 'awaiting_feature');
    const ins = pick('insurance_provider', 'insurance_policy_number', 'insurance_claim_number');
    if (ins.size) await save('insurance', plain(ins), 'awaiting_feature');

    // Lists → kept until Medications / Vaccinations / Pet Wallet ship (Phases 4 and 6).
    for (const [kind, items] of itemFinal) {
      for (const [idx, fields] of [...items.entries()].sort((a, b) => a[0] - b[0])) {
        await save(
          ITEM_KIND[kind as ListKind],
          { ...plain(fields), list: kind, index: idx },
          'awaiting_feature',
        );
      }
    }

    docUpdate.status = 'confirmed';
    docUpdate.status_reason = null;
    await tx`update public.pet_documents set ${tx(docUpdate)} where id = ${documentId}`;
    await audit(tx, doc.household_id, 'document.reviewed', 'document', documentId, doc.pet_id, {
      confirmed: input.decisions.filter((d) => d.action === 'confirmed').length,
      corrected: input.decisions.filter((d) => d.action === 'corrected').length,
      rejected: input.decisions.filter((d) => d.action === 'rejected').length,
    });
  });
  return getDocument(ctx, documentId);
}

/** Reopen a confirmed document to review it again (earlier confirmations stay in history). */
export async function reopenReview(ctx: AuthContext, documentId: string): Promise<DocumentDto> {
  await withUser(ctx, async (tx) => {
    const [d] = await tx<{ status: string; ok: boolean }[]>`
      select status, public.pp_has_pet_perm(pet_id, 'manage_documents') as ok from public.pet_documents where id = ${documentId}`;
    if (!d) throw new AppError('NOT_FOUND');
    if (!d.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to review this document.');
    if (d.status !== 'confirmed')
      throw new AppError('CONFLICT', 'Only confirmed documents can be reopened.');
    const [e] = await tx<
      { id: string }[]
    >`select id from public.document_extractions where document_id = ${documentId} and status <> 'failed' limit 1`;
    if (!e) throw new AppError('CONFLICT', 'There’s no AI reading to review for this document.');
    await tx`update public.pet_documents set status = 'review_required' where id = ${documentId}`;
  });
  return getDocument(ctx, documentId);
}
