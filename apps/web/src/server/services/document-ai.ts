import 'server-only';
import { notifyUser } from '../notify/engine';
import sharp from 'sharp';
import { AppError, todayIn, type AcceptedDocumentType } from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import {
  EXTRACTION_INSTRUCTIONS,
  EXTRACTION_SCHEMA,
  PROMPT_VERSION,
  SCHEMA_VERSION,
  chunkPages,
  normalizeExtraction,
  shouldEscalate,
  type NormalizedExtraction,
  type RawExtraction,
} from '../ai/extraction';
import {
  AiBudgetError,
  AiRetryableError,
  aiAvailable,
  aiProvider,
  type ContentPart,
  type Usage,
} from '../ai/provider';
import {
  BUDGET_MESSAGE,
  assertWithinBudget,
  consumeQuota,
  logAiUsage,
  refundQuota,
} from '../ai/usage';
import { withService, withUser } from '../db';
import { textFingerprint } from '../documents/files';
import { env } from '../env';
import { enqueueJob } from '../jobs/queue';
import { loadPdf } from '../pdf';
import { fileStore } from '../storage';
import { audit } from './audit';
import { DOC_BUCKET } from './documents';

const MAX_TEXT_CHARS = 80_000;
const MAX_IMAGE_PAGES = 20;

// ── Asking for a document to be read ────────────────────────────────────────
export async function requestRead(ctx: AuthContext, documentId: string): Promise<void> {
  const doc = await withUser(ctx, async (tx) => {
    const [d] = await tx<
      {
        household_id: string;
        pet_id: string;
        status: string;
        archived_at: Date | null;
        ok: boolean;
        consent: boolean;
      }[]
    >`
      select d.household_id, d.pet_id, d.status, d.archived_at,
             public.pp_has_pet_perm(d.pet_id, 'manage_documents') as ok,
             coalesce((select p.privacy_prefs->>'ai_processing_consent_at' is not null
                         from public.profiles p where p.id = ${ctx.userId}), false) as consent
        from public.pet_documents d where d.id = ${documentId}`;
    if (!d) throw new AppError('NOT_FOUND', 'We couldn’t find that document.');
    if (!d.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this document.');
    return d;
  });
  if (!aiAvailable())
    throw new AppError(
      'NOT_CONFIGURED',
      'AI reading isn’t set up yet. Your document is saved and searchable by its name.',
    );
  if (!doc.consent)
    throw new AppError(
      'FORBIDDEN',
      'To have PawPilot read documents with AI, turn on “Let AI read documents” in Settings → Privacy.',
      { details: { needsConsent: true } },
    );
  if (doc.archived_at)
    throw new AppError('VALIDATION_FAILED', 'Restore this document before reading it.');
  if (doc.status === 'queued' || doc.status === 'processing')
    throw new AppError('CONFLICT', 'This document is already being read.');

  await consumeQuota(doc.household_id, 'ai_extractions');
  let delaySec = 0;
  let reason: string | null = null;
  try {
    await assertWithinBudget();
  } catch {
    delaySec = 3600;
    reason = BUDGET_MESSAGE;
  }
  await withService(async (tx) => {
    await tx`update public.pet_documents
                set status = 'queued', status_reason = ${reason}, cancel_requested = false
              where id = ${documentId}`;
    await enqueueJob(
      'process_document',
      { documentId, userId: ctx.userId },
      { householdId: doc.household_id, dedupeKey: documentId, delaySec, maxAttempts: 3, tx },
    );
  });
  await withUser(ctx, (tx) =>
    audit(tx, doc.household_id, 'document.read_requested', 'document', documentId, doc.pet_id, {}),
  );
}

export async function cancelRead(ctx: AuthContext, documentId: string): Promise<void> {
  const r = await withUser(ctx, async (tx) => {
    const [d] = await tx<{ household_id: string; status: string; ok: boolean }[]>`
      select household_id, status, public.pp_has_pet_perm(pet_id, 'manage_documents') as ok
        from public.pet_documents where id = ${documentId}`;
    if (!d) throw new AppError('NOT_FOUND');
    if (!d.ok)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this document.');
    if (d.status === 'queued') {
      await tx`update public.pet_documents set status = 'cancelled', status_reason = null where id = ${documentId}`;
      return { household: d.household_id, refund: true };
    }
    if (d.status === 'processing') {
      await tx`update public.pet_documents set cancel_requested = true where id = ${documentId}`;
      return { household: d.household_id, refund: false };
    }
    throw new AppError('CONFLICT', 'This document isn’t being read right now.');
  });
  if (r.refund) {
    await withService(
      (tx) => tx`update public.jobs set status = 'cancelled'
                  where kind = 'process_document' and dedupe_key = ${documentId} and status = 'queued'`,
    );
    await refundQuota(r.household, 'ai_extractions');
  }
}

// ── Background: read the document ───────────────────────────────────────────
type DocForAi = {
  id: string;
  household_id: string;
  pet_id: string;
  status: string;
  cancel_requested: boolean;
  mime_type: AcceptedDocumentType;
  storage_path: string;
  page_count: number | null;
  has_text_layer: boolean | null;
  type_confirmed: boolean;
  timezone: string;
};

async function setStatus(id: string, status: string, reason: string | null) {
  await withService(
    (tx) =>
      tx`update public.pet_documents set status = ${status}, status_reason = ${reason} where id = ${id}`,
  );
}

async function buildContent(
  doc: DocForAi,
  original: Uint8Array,
): Promise<{ content: ContentPart[]; textLayer: string[] | null }> {
  if (doc.mime_type === 'application/pdf') {
    const pdf = await loadPdf(original);
    try {
      const pages = Math.min(pdf.numPages, 60);
      const textLayer = await pdf.textByPage(pages);
      const enoughText = textLayer.join('').replace(/\s/g, '').length >= 40 * pages;
      if (enoughText) {
        let text = textLayer.map((t, i) => `=== Page ${i + 1} ===\n${t}`).join('\n\n');
        if (text.length > MAX_TEXT_CHARS)
          text = text.slice(0, MAX_TEXT_CHARS) + '\n[…document continues]';
        return {
          content: [{ type: 'input_text', text: `The document text, page by page:\n\n${text}` }],
          textLayer,
        };
      }
      // Scanned PDF: send page pictures.
      const content: ContentPart[] = [
        {
          type: 'input_text',
          text: `This document has ${pdf.numPages} page(s). Page images follow in order.`,
        },
      ];
      for (let p = 1; p <= Math.min(pdf.numPages, MAX_IMAGE_PAGES); p++) {
        const jpeg = await pdf.renderPage(p, 1600);
        content.push({ type: 'input_text', text: `Page ${p}:` });
        content.push({
          type: 'input_image',
          image_url: `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`,
          detail: 'high',
        });
      }
      return { content, textLayer: null };
    } finally {
      await pdf.destroy();
    }
  }
  const jpeg = await sharp(original, { limitInputPixels: 60_000_000 })
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer();
  return {
    content: [
      { type: 'input_text', text: 'This document is a single photo (page 1).' },
      {
        type: 'input_image',
        image_url: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
        detail: 'high',
      },
    ],
    textLayer: null,
  };
}

export interface JobOutcome {
  retryInSec?: number;
}

/** Runs in the background worker. Decides itself whether a failure is worth retrying. */
export async function processDocument(
  payload: { documentId: string; userId?: string },
  attempt: number,
  maxAttempts: number,
): Promise<JobOutcome> {
  const [doc] = await withService(
    (tx) => tx<DocForAi[]>`
      select d.id, d.household_id, d.pet_id, d.status, d.cancel_requested, d.mime_type, d.storage_path, d.page_count,
             d.has_text_layer, d.type_confirmed, h.timezone
        from public.pet_documents d join public.households h on h.id = d.household_id
       where d.id = ${payload.documentId}`,
  );
  if (!doc) return {}; // deleted meanwhile
  if (doc.status === 'cancelled') return {};
  if (doc.cancel_requested) {
    await withService(
      (tx) =>
        tx`update public.pet_documents set status = 'cancelled', cancel_requested = false, status_reason = null where id = ${doc.id}`,
    );
    await refundQuota(doc.household_id, 'ai_extractions');
    return {};
  }
  if (doc.status !== 'queued' && doc.status !== 'processing') return {};
  const provider = aiProvider();
  if (!provider) {
    await setStatus(doc.id, 'failed', 'AI reading isn’t set up yet.');
    await refundQuota(doc.household_id, 'ai_extractions');
    return {};
  }
  try {
    await assertWithinBudget();
  } catch {
    await setStatus(doc.id, 'queued', BUDGET_MESSAGE);
    await logAiUsage({
      householdId: doc.household_id,
      userId: payload.userId ?? null,
      feature: 'extract',
      model: env.aiModelExtract,
      status: 'blocked_budget',
      documentId: doc.id,
    });
    return { retryInSec: 3600 };
  }

  await withService(
    (tx) => tx`update public.pet_documents set status = 'processing', status_reason = null,
                 processing_attempts = processing_attempts + 1 where id = ${doc.id}`,
  );

  const totals: Usage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
  let cost = 0;
  const models: string[] = [];
  try {
    const original = await fileStore().get(DOC_BUCKET, doc.storage_path);
    if (!original) throw new AppError('NOT_FOUND', 'The file for this document is missing.');
    const { content, textLayer } = await buildContent(doc, original);
    const pets = await withService(
      (tx) =>
        tx<
          { id: string; name: string }[]
        >`select id, name from public.pets where household_id = ${doc.household_id}`,
    );
    const today = todayIn(doc.timezone);

    const read = async (model: string): Promise<NormalizedExtraction> => {
      const started = Date.now();
      try {
        const r = await provider.structured<RawExtraction>({
          model,
          instructions: EXTRACTION_INSTRUCTIONS,
          content,
          schemaName: 'pet_document',
          schema: EXTRACTION_SCHEMA,
          maxOutputTokens: 24000,
        });
        totals.inputTokens += r.usage.inputTokens;
        totals.outputTokens += r.usage.outputTokens;
        models.push(r.model);
        cost += await logAiUsage({
          householdId: doc.household_id,
          userId: payload.userId ?? null,
          feature: 'extract',
          model: r.model,
          usage: r.usage,
          latencyMs: Date.now() - started,
          status: 'ok',
          documentId: doc.id,
        });
        return normalizeExtraction(r.data, {
          textLayer,
          pageCount: doc.page_count ?? 1,
          pets,
          assignedPetId: doc.pet_id,
          today,
        });
      } catch (e) {
        await logAiUsage({
          householdId: doc.household_id,
          userId: payload.userId ?? null,
          feature: 'extract',
          model,
          latencyMs: Date.now() - started,
          status: 'error',
          documentId: doc.id,
        });
        throw e;
      }
    };

    let result = await read(env.aiModelExtract);
    if (
      shouldEscalate(result) &&
      env.aiModelExtractStrong &&
      env.aiModelExtractStrong !== env.aiModelExtract
    ) {
      try {
        await assertWithinBudget();
        const second = await read(env.aiModelExtractStrong);
        if (second.validationIssues.length <= result.validationIssues.length) result = second;
      } catch {
        // Keep the first reading; the person reviews everything anyway.
      }
    }

    // Stopped while we were reading? Discard the result.
    const [now] = await withService(
      (tx) =>
        tx<
          { cancel_requested: boolean }[]
        >`select cancel_requested from public.pet_documents where id = ${doc.id}`,
    );
    if (!now) return {};
    if (now.cancel_requested) {
      await withService(
        (tx) =>
          tx`update public.pet_documents set status = 'cancelled', cancel_requested = false where id = ${doc.id}`,
      );
      return {};
    }

    await saveExtraction(doc, result, {
      model: models.at(-1) ?? env.aiModelExtract,
      modelFirst: models[0] ?? env.aiModelExtract,
      usage: totals,
      cost,
      textLayer,
    });
    await notifyDocumentRead(doc.id, true);
    return {};
  } catch (e) {
    if (e instanceof AiBudgetError) {
      await setStatus(doc.id, 'queued', BUDGET_MESSAGE);
      return { retryInSec: 3600 };
    }
    const retryable = e instanceof AiRetryableError;
    if (retryable && attempt < maxAttempts) {
      await setStatus(
        doc.id,
        'queued',
        'Reading is taking longer than usual. We’ll try again in a moment.',
      );
      return { retryInSec: Math.min(60 * 2 ** attempt, 900) };
    }
    const message =
      e instanceof AppError
        ? e.message
        : retryable
          ? 'The AI service is busy right now. Tap “Try again” in a few minutes.'
          : 'Something went wrong while reading this document. Tap “Try again”.';
    await setStatus(doc.id, 'failed', message);
    await withService(
      (
        tx,
      ) => tx`insert into public.document_extractions (household_id, document_id, version, status, model_classify,
                   model_extract, prompt_version, schema_version, error_code, error_message, input_tokens, output_tokens, cost_estimate_usd)
                 values (${doc.household_id}, ${doc.id},
                   coalesce((select max(version) from public.document_extractions where document_id = ${doc.id}), 0) + 1,
                   'failed', ${models[0] ?? env.aiModelExtract}, ${models.at(-1) ?? env.aiModelExtract}, ${PROMPT_VERSION}, ${SCHEMA_VERSION},
                   ${e instanceof AppError ? e.code : retryable ? 'AI_BUSY' : 'INTERNAL'}, ${message.slice(0, 500)},
                   ${totals.inputTokens}, ${totals.outputTokens}, ${cost})`,
    );
    // The household didn't get a reading, so the allowance is given back.
    await refundQuota(doc.household_id, 'ai_extractions');
    await notifyDocumentRead(doc.id, false);
    if (!(e instanceof AppError) && !retryable)
      console.error('[ai] document processing failed:', e instanceof Error ? e.name : 'unknown');
    return {};
  }
}

/** Tell the person who uploaded a document that reading finished (in-app, plus push if they allow it). */
async function notifyDocumentRead(documentId: string, ok: boolean) {
  try {
    const [d] = await withService(
      (tx) => tx<
        { created_by: string | null; household_id: string; title: string; pet_name: string }[]
      >`
        select d.created_by, d.household_id, d.title, p.name as pet_name
          from public.pet_documents d join public.pets p on p.id = d.pet_id where d.id = ${documentId}`,
    );
    if (!d?.created_by) return;
    await notifyUser(d.created_by, {
      householdId: d.household_id,
      category: 'document_processing',
      title: ok ? `Ready to review: ${d.title}` : `We couldn’t read ${d.title}`,
      body: ok
        ? `Check what we found in ${d.pet_name}’s document before anything is saved.`
        : 'Open the document to try again.',
      deepLink: ok ? `/inbox/${documentId}/review` : `/inbox/${documentId}`,
      entityType: 'pet_document',
      entityId: documentId,
      dedupeKey: `doc:${documentId}:${ok ? 'ready' : 'failed'}:${Date.now().toString(36).slice(0, -4)}`,
    });
  } catch (e) {
    console.error(
      '[notify] document notification failed:',
      e instanceof Error ? e.message : 'unknown',
    );
  }
}

async function saveExtraction(
  doc: DocForAi,
  r: NormalizedExtraction,
  meta: {
    model: string;
    modelFirst: string;
    usage: Usage;
    cost: number;
    textLayer: string[] | null;
  },
) {
  const extra: Record<string, unknown> = {};
  for (const k of ['fees', 'lab_results', 'conditions'] as const)
    if (r.lists[k]) extra[k] = r.lists[k];
  const needsChunks = !(meta.textLayer && meta.textLayer.join('').trim());
  const fingerprint = needsChunks ? textFingerprint(r.pageTexts.join('\n')) : null;
  await withService(async (tx) => {
    await tx`
      insert into public.document_extractions (household_id, document_id, version, status, model_classify, model_extract,
        prompt_version, schema_version, classified_type, type_confidence, pet_match, summary, fields, line_items,
        medications, vaccinations, treatments, follow_ups, extra_lists, validation_issues, injection_suspected,
        input_tokens, output_tokens, cost_estimate_usd)
      values (${doc.household_id}, ${doc.id},
        coalesce((select max(version) from public.document_extractions where document_id = ${doc.id}), 0) + 1,
        ${r.status}, ${meta.modelFirst}, ${meta.model}, ${PROMPT_VERSION}, ${SCHEMA_VERSION}, ${r.classifiedType},
        ${r.typeConfidence}, ${tx.json(r.petMatch as never)}, ${r.summary}, ${tx.json(r.fields as never)},
        ${tx.json((r.lists.line_items ?? []) as never)}, ${tx.json((r.lists.medications ?? []) as never)},
        ${tx.json((r.lists.vaccinations ?? []) as never)}, ${tx.json((r.lists.treatments ?? []) as never)},
        ${tx.json((r.lists.follow_ups ?? []) as never)}, ${tx.json(extra as never)},
        ${tx.json(r.validationIssues as never)}, ${r.injectionSuspected},
        ${meta.usage.inputTokens}, ${meta.usage.outputTokens}, ${meta.cost})`;
    await tx`
      update public.pet_documents
         set status = 'review_required', status_reason = null,
             document_type = case when type_confirmed then document_type else ${r.classifiedType}::public.pp_document_type end,
             text_fingerprint = coalesce(${fingerprint}, text_fingerprint)
       where id = ${doc.id}`;
    if (needsChunks) {
      // Photos and scans: the AI's transcription becomes the searchable text.
      await tx`delete from public.document_chunks where document_id = ${doc.id}`;
      for (const [i, c] of chunkPages(r.pageTexts).entries())
        await tx`insert into public.document_chunks (household_id, document_id, pet_id, chunk_index, page, content)
                 values (${doc.household_id}, ${doc.id}, ${doc.pet_id}, ${i}, ${c.page}, ${c.content})`;
      if (fingerprint) {
        const same = await tx<{ id: string }[]>`
          select id from public.pet_documents
           where household_id = ${doc.household_id} and id <> ${doc.id} and text_fingerprint = ${fingerprint} limit 3`;
        for (const o of same)
          await tx`insert into public.document_duplicates (household_id, document_id, matches_document_id, match_kind, similarity)
                   values (${doc.household_id}, ${doc.id}, ${o.id}, 'text_similar', 0.99) on conflict do nothing`;
      }
    }
    await enqueueJob(
      'embed_document',
      { documentId: doc.id },
      { householdId: doc.household_id, dedupeKey: doc.id, tx },
    );
  });
}

// ── Background: search vectors for the assistant ────────────────────────────
export async function embedDocument(payload: { documentId: string }): Promise<JobOutcome> {
  const provider = aiProvider();
  if (!provider) return {};
  const chunks = await withService(
    (tx) => tx<{ id: string; household_id: string; content: string }[]>`
      select id, household_id, content from public.document_chunks
       where document_id = ${payload.documentId} and embedding is null order by chunk_index limit 256`,
  );
  if (!chunks.length) return {};
  try {
    await assertWithinBudget();
  } catch {
    return { retryInSec: 3600 };
  }
  for (let i = 0; i < chunks.length; i += 64) {
    const batch = chunks.slice(i, i + 64);
    const started = Date.now();
    const r = await provider.embed(
      batch.map((c) => c.content),
      env.aiModelEmbedding,
    );
    await logAiUsage({
      householdId: batch[0]!.household_id,
      userId: null,
      feature: 'embedding',
      model: env.aiModelEmbedding,
      usage: r.usage,
      latencyMs: Date.now() - started,
      status: 'ok',
      documentId: payload.documentId,
    });
    await withService(async (tx) => {
      for (const [j, c] of batch.entries()) {
        const v = r.vectors[j];
        if (!v || v.length !== 1536) continue;
        await tx`update public.document_chunks set embedding = ${`[${v.join(',')}]`}::extensions.vector where id = ${c.id}`;
      }
    });
  }
  return {};
}
