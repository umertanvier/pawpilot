/**
 * TEST DOUBLE for the OpenAI API, used ONLY by the end-to-end test suite (never deployed,
 * never imported by application code). It speaks the same HTTP shapes PawPilot's provider
 * uses — Responses API with a JSON schema, streaming Server-Sent Events, and embeddings — so
 * the real request/response code path is exercised without calling a paid service.
 *
 * "Reading" is a few regular expressions over the document text the app sends, which is
 * enough to drive the review screens with realistic values.
 */
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_OPENAI_PORT ?? 54398);
const F = (value, quote = value, confidence = 0.96) => ({
  value: value ?? null,
  page: value ? 1 : null,
  quote: value ? quote : null,
  confidence: value ? confidence : 0,
});
const FIELD_KEYS = [
  'clinic_name',
  'clinic_phone',
  'clinic_address',
  'provider_name',
  'document_date',
  'visit_date',
  'patient_weight',
  'subtotal',
  'tax',
  'discount',
  'total',
  'amount_paid',
  'balance_due',
  'payment_terms',
  'exclusions',
  'insurance_provider',
  'insurance_policy_number',
  'insurance_claim_number',
];
const LISTS = [
  'medications',
  'vaccinations',
  'treatments',
  'line_items',
  'fees',
  'follow_ups',
  'lab_results',
  'conditions',
];

function extract(text) {
  const fields = Object.fromEntries(FIELD_KEYS.map((k) => [k, F(null)]));
  const lists = Object.fromEntries(LISTS.map((k) => [k, []]));
  const clinic = text.match(/^([^\n]*Clinic[^\n(]*)/m)?.[1]?.trim();
  if (clinic) fields.clinic_name = F(clinic);
  const phone = text.match(/\(\d{3}\) \d{3}-\d{4}/)?.[0];
  if (phone) fields.clinic_phone = F(phone);
  const date = text.match(/Date: (\d{2}\/\d{2}\/\d{4})/);
  if (date) fields.document_date = F(date[1], date[0]);
  const weight = text.match(/Weight: ([\d.]+ lb)/);
  if (weight) fields.patient_weight = F(weight[1], weight[0], 0.72);
  const vac = text.match(
    /(Rabies vaccine[^.\n]*?) given (\d{2}\/\d{2}\/\d{4})\.(?: Next due (\d{2}\/\d{2}\/\d{4}))?/,
  );
  if (vac)
    lists.vaccinations.push({
      name: F(vac[1]),
      date_given: F(vac[2], `given ${vac[2]}`),
      next_due_date: vac[3] ? F(vac[3], `Next due ${vac[3]}`) : F(null),
      lot_number: F(null),
      manufacturer: F(null),
    });
  const med = text.match(/(Apoquel) (\d+ mg) - (give 1 tablet by mouth twice daily with food)/);
  if (med)
    lists.medications.push({
      name: F(med[1]),
      strength: F(med[2]),
      dosage: F('1 tablet'),
      frequency: F('twice daily'),
      route: F('by mouth'),
      quantity: F(null),
      refills: F(null),
      start_date: F(null),
      end_date: F(null),
      instructions: F(med[3]),
    });
  return {
    document_type: vac ? 'vaccination_certificate' : 'other',
    type_confidence: vac ? 0.95 : 0.4,
    summary: vac
      ? `Rabies vaccination record from ${clinic ?? 'a clinic'}${date ? ` dated ${date[1]}` : ''}.`
      : 'A pet-related document.',
    pet_names: text.match(/Patient: (\w+)/)?.slice(1) ?? [],
    fields,
    lists,
    currency: 'USD',
    injection_detected: false,
    page_texts: [],
  };
}

const textOf = (input) =>
  (input ?? [])
    .flatMap((m) =>
      Array.isArray(m.content)
        ? m.content
        : [{ type: 'input_text', text: String(m.content ?? '') }],
    )
    .filter((c) => c.type === 'input_text')
    .map((c) => c.text)
    .join('\n');

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

createServer(async (req, res) => {
  try {
    if (req.headers.authorization !== 'Bearer e2e-openai-key') {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: { message: 'bad key' } }));
    }
    const b = await body(req);
    if (req.url === '/v1/embeddings') {
      const input = Array.isArray(b.input) ? b.input : [b.input];
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(
        JSON.stringify({
          data: input.map((t, index) => {
            const v = new Array(1536).fill(0);
            for (const w of String(t).toLowerCase().split(/\W+/))
              if (w) v[(w.charCodeAt(0) * 31 + w.length) % 1536] += 1;
            const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
            return { index, embedding: v.map((x) => x / n) };
          }),
          usage: { prompt_tokens: 10, total_tokens: 10 },
        }),
      );
    }
    if (req.url === '/v1/responses' && b.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ctx = textOf(b.input);
      const hasRabies = /Rabies vaccine/.test(ctx);
      const answer = hasRabies
        ? 'According to your vaccination record, the rabies vaccine was given on 03/14/2026 [D1 p1]. The record says the next one is due 03/14/2029.'
        : 'I couldn’t find that in your documents yet. Try uploading the related paperwork.';
      for (const piece of answer.match(/[\s\S]{1,16}/g)) {
        res.write(
          `event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: piece })}\n\n`,
        );
        await new Promise((r) => setTimeout(r, 15));
      }
      res.write(
        `event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { model: b.model, usage: { input_tokens: 800, output_tokens: 60 } } })}\n\n`,
      );
      return res.end();
    }
    if (req.url === '/v1/responses') {
      const data = extract(textOf(b.input));
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(
        JSON.stringify({
          status: 'completed',
          model: b.model,
          output: [
            { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] },
          ],
          usage: { input_tokens: 1500, output_tokens: 400 },
        }),
      );
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: `mock: no route ${req.url}` } }));
  } catch (e) {
    console.error('[mock-openai]', e);
    res.writeHead(500);
    res.end();
  }
}).listen(PORT, '127.0.0.1', () => console.log(`[mock-openai] listening on ${PORT}`));
