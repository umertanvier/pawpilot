/**
 * Phase 6 integration tests: Pet Wallet (T-FIN-01…03), Ready to add from confirmed documents,
 * insurance (T-FIN-04), Claim Pack (T-FIN-05), Vet Bill Rescue estimates from documents with the
 * explanation safety check (T-FIN-06), comparisons and questions (T-FIN-07), the Assistance
 * Finder and applications (T-FIN-08), out-of-pocket planning, the cost forecast, and directory
 * editing. AI goes to a stand-in; files to an in-memory store.
 */
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as households from '@/app/api/v1/households/route';
import * as pets from '@/app/api/v1/pets/route';
import * as categories from '@/app/api/v1/expense-categories/route';
import * as category from '@/app/api/v1/expense-categories/[id]/route';
import * as expenses from '@/app/api/v1/expenses/route';
import * as expense from '@/app/api/v1/expenses/[id]/route';
import * as exportRoute from '@/app/api/v1/expenses/export/route';
import * as summary from '@/app/api/v1/wallet/summary/route';
import * as ready from '@/app/api/v1/wallet/ready/route';
import * as policies from '@/app/api/v1/insurance/policies/route';
import * as policy from '@/app/api/v1/insurance/policies/[id]/route';
import * as claims from '@/app/api/v1/insurance/claims/route';
import * as claim from '@/app/api/v1/insurance/claims/[id]/route';
import * as claimDocs from '@/app/api/v1/insurance/claims/[id]/documents/route';
import * as claimPack from '@/app/api/v1/insurance/claims/[id]/pack/route';
import * as estimates from '@/app/api/v1/vet-estimates/route';
import * as estimate from '@/app/api/v1/vet-estimates/[id]/route';
import * as analysis from '@/app/api/v1/vet-estimates/[id]/analysis/route';
import * as estQuestions from '@/app/api/v1/vet-estimates/[id]/questions/route';
import * as estSummary from '@/app/api/v1/vet-estimates/[id]/summary/route';
import * as comparisons from '@/app/api/v1/estimate-comparisons/route';
import * as comparison from '@/app/api/v1/estimate-comparisons/[id]/route';
import * as cmpQuestions from '@/app/api/v1/estimate-comparisons/[id]/questions/route';
import * as qList from '@/app/api/v1/question-lists/[id]/route';
import * as qRefresh from '@/app/api/v1/question-lists/[id]/refresh/route';
import * as cases from '@/app/api/v1/cost-cases/route';
import * as search from '@/app/api/v1/assistance/search/route';
import * as programReport from '@/app/api/v1/assistance/programs/[id]/report/route';
import * as applications from '@/app/api/v1/assistance/applications/route';
import * as application from '@/app/api/v1/assistance/applications/[id]/route';
import * as appDocs from '@/app/api/v1/assistance/applications/[id]/documents/route';
import * as appPack from '@/app/api/v1/assistance/applications/[id]/pack/route';
import * as overview from '@/app/api/v1/vet-bills/overview/route';
import * as billDocs from '@/app/api/v1/vet-bills/documents/route';
import * as forecasts from '@/app/api/v1/forecasts/route';
import * as forecast from '@/app/api/v1/forecasts/[id]/route';
import * as forecastSugg from '@/app/api/v1/forecasts/[id]/suggestions/route';
import * as forecastItems from '@/app/api/v1/forecasts/[id]/items/route';
import * as adminPrograms from '@/app/api/v1/admin/assistance/programs/route';
import * as adminProgram from '@/app/api/v1/admin/assistance/programs/[id]/route';
import * as adminStatus from '@/app/api/v1/admin/assistance/programs/[id]/status/route';
import * as adminReports from '@/app/api/v1/admin/assistance/reports/route';
import * as calendar from '@/app/api/v1/calendar/route';
import { setAiProviderForTests, type AiProvider } from '@/server/ai/provider';
import { markReauthenticated } from '@/server/services/account';
import { memoryFileStore, setFileStoreForTests } from '@/server/storage';
import { call, createUser, db, installFakeAuth, uniqueEmail } from './helpers';

const store = memoryFileStore();
beforeAll(() => {
  db();
  setFileStoreForTests(store);
});
afterAll(() => setFileStoreForTests(null));
beforeEach(() => installFakeAuth());
afterEach(() => setAiProviderForTests(null));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function get(
  handler: (req: Request, ctx?: { params?: Promise<Record<string, string>> }) => Promise<Response>,
  user: string,
  path: string,
  params: Record<string, string> = {},
) {
  const res = await handler(
    new Request(`http://localhost:3000${path}`, {
      headers: { 'x-test-user': user, 'x-forwarded-for': '10.0.0.7' },
    }),
    { params: Promise.resolve(params) },
  );
  const buf = new Uint8Array(await res.arrayBuffer());
  let json: Json = null;
  try {
    json = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    json = null;
  }
  return { status: res.status, json, bytes: buf, headers: res.headers };
}

const today = () => new Date().toISOString().slice(0, 10);
const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function household(plan: 'free' | 'plus' | 'family' = 'family') {
  const owner = await createUser(uniqueEmail('mowner'));
  const h = await call(households.POST, {
    user: owner,
    body: { name: 'Maple House', timezone: 'America/New_York' },
  });
  const householdId = h.json.id as string;
  await db()`update public.subscriptions set plan_code = ${plan}, current_period_end = now() + interval '30 days' where household_id = ${householdId}`;
  const p = await call(pets.POST, { user: owner, body: { name: 'Juniper', species: 'dog' } });
  const cats = await get(categories.GET, owner, '/x');
  const cat = (slug: string) => cats.json.data.find((c: Json) => c.slug === slug).id as string;
  return { owner, householdId, petId: p.json.id as string, cat };
}

/** A member with chosen per-pet flags (inserted directly; invitations are Phase 5's tests). */
async function member(
  h: { householdId: string; petId: string },
  role: 'family' | 'caregiver',
  flags: Record<string, boolean>,
) {
  const user = await createUser(uniqueEmail(role));
  const [m] = await db()<{ id: string }[]>`
    insert into public.household_members (household_id, user_id, role) values (${h.householdId}, ${user}, ${role}) returning id`;
  await db()`insert into public.pet_permissions ${db()({
    household_id: h.householdId,
    pet_id: h.petId,
    member_id: m!.id,
    can_view: true,
    can_view_health: true,
    can_view_documents: true,
    can_view_expenses: flags.view_expenses ?? false,
    can_manage_expenses: flags.manage_expenses ?? false,
    can_view_insurance: flags.view_insurance ?? false,
  })}`;
  return user;
}

async function pdfBytes(pages: number, label: string): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++)
    d.addPage([300, 300]).drawText(`${label} ${i + 1}`, { x: 20, y: 150 });
  return d.save();
}

/** A confirmed document (as the Phase 3 review would leave it), with its file in the store. */
async function confirmedDoc(
  h: { householdId: string; petId: string; owner: string },
  o: {
    type: string;
    title: string;
    date: string;
    clinic?: string;
    totals?: Record<string, number | string>;
    lines?: { description: string; amount: number; quantity?: number }[];
    insurance?: Record<string, string>;
    pages?: number;
  },
) {
  const id = crypto.randomUUID();
  const path = `${h.householdId}/${id}.pdf`;
  const bytes = await pdfBytes(o.pages ?? 1, o.title);
  await store.put('pet-documents', path, bytes, 'application/pdf');
  await db()`insert into public.pet_documents ${db()({
    id,
    household_id: h.householdId,
    pet_id: h.petId,
    title: o.title,
    original_filename: `${o.title}.pdf`,
    mime_type: 'application/pdf',
    size_bytes: bytes.length,
    storage_path: path,
    sha256: id.replace(/-/g, '').padEnd(64, '0'),
    document_type: o.type,
    document_date: o.date,
    status: 'confirmed',
    page_count: o.pages ?? 1,
  })}`;
  const f = (v: unknown) => ({ value: v, normalized: v });
  const ins = (kind: string, data: Record<string, unknown>) =>
    db()`insert into public.confirmed_items (household_id, pet_id, document_id, kind, data, status)
         values (${h.householdId}, ${h.petId}, ${id}, ${kind}, ${db().json(data as never)}, ${kind === 'document_facts' ? 'applied' : 'awaiting_feature'})`;
  await ins('document_facts', {
    clinic_name: f(o.clinic ?? 'Maple Animal Hospital'),
    document_date: f(o.date),
  });
  if (o.totals)
    await ins(
      'invoice_totals',
      Object.fromEntries(Object.entries(o.totals).map(([k, v]) => [k, f(v)])),
    );
  for (const [i, l] of (o.lines ?? []).entries())
    await ins('line_item', {
      list: 'line_items',
      index: i,
      description: f(l.description),
      amount: f(l.amount),
      quantity: f(l.quantity ?? null),
    });
  if (o.insurance)
    await ins(
      'insurance',
      Object.fromEntries(Object.entries(o.insurance).map(([k, v]) => [k, f(v)])),
    );
  return id;
}

// ════════════════════════════ Pet Wallet ════════════════════════════
describe('Pet Wallet', () => {
  it('T-FIN-01: add an expense — plan, permissions, validation, shared expenses', async () => {
    const free = await household('free');
    const blocked = await call(expenses.POST, {
      user: free.owner,
      body: {
        petId: free.petId,
        amountCents: 1000,
        spentOn: today(),
        categoryId: free.cat('food'),
      },
    });
    expect(blocked.status).toBe(402);
    expect(blocked.json.error.message).toBe('Pet Wallet is part of the Plus and Family plans.');

    const h = await household('plus');
    const ok = await call(expenses.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        amountCents: 12550,
        spentOn: daysFromNow(-3),
        categoryId: h.cat('vet_visits'),
        provider: 'Maple Animal Hospital',
        description: 'Ear recheck',
      },
    });
    expect(ok.status, JSON.stringify(ok.json)).toBe(201);
    expect(ok.json).toMatchObject({
      amountCents: 12550,
      kind: 'actual',
      categoryName: 'Vet visits',
      petName: 'Juniper',
      provenance: 'owner_entered',
      canEdit: true,
    });
    const future = await call(expenses.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        amountCents: 100,
        spentOn: daysFromNow(30),
        categoryId: h.cat('food'),
      },
    });
    expect(future.status).toBe(422);
    expect(future.json.error.fields.spentOn).toMatch(/Mark it as estimated/);
    expect(
      (
        await call(expenses.POST, {
          user: h.owner,
          body: {
            petId: h.petId,
            kind: 'estimated',
            amountCents: 80000,
            spentOn: daysFromNow(30),
            categoryId: h.cat('vet_visits'),
            description: 'Dental',
          },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await call(expenses.POST, {
          user: h.owner,
          body: {
            petId: null,
            amountCents: 4500,
            spentOn: today(),
            categoryId: h.cat('supplies'),
            description: 'Poop bags',
          },
        })
      ).json.petName,
    ).toBeNull();
    expect(
      (
        await call(expenses.POST, {
          user: h.owner,
          body: { petId: h.petId, amountCents: -1, spentOn: today(), categoryId: h.cat('food') },
        })
      ).status,
    ).toBe(422);

    // A caregiver without expense permission sees nothing and can't add.
    await db()`update public.subscriptions set plan_code = 'family' where household_id = ${h.householdId}`;
    const care = await member(h, 'caregiver', {});
    expect((await get(expenses.GET, care, '/x')).json.data).toEqual([]);
    expect(
      (
        await call(expenses.POST, {
          user: care,
          body: { petId: h.petId, amountCents: 100, spentOn: today(), categoryId: h.cat('food') },
        })
      ).status,
    ).toBe(403);
    // A family member with "view" only sees but can't change.
    const viewer = await member(h, 'family', { view_expenses: true });
    const seen = await get(expenses.GET, viewer, '/x');
    expect(seen.json.total).toBe(3);
    expect(seen.json.data.every((e: Json) => e.canEdit === false)).toBe(true);
    expect(
      (
        await call(expense.PATCH, {
          user: viewer,
          method: 'PATCH',
          params: { id: ok.json.id },
          body: { amountCents: 1 },
        })
      ).status,
    ).toBe(403);
  });

  it('T-FIN-02: update, delete, search, filter, sort and custom categories', async () => {
    const h = await household('plus');
    const add = (amountCents: number, spentOn: string, slug: string, provider: string) =>
      call(expenses.POST, {
        user: h.owner,
        body: { petId: h.petId, amountCents, spentOn, categoryId: h.cat(slug), provider },
      });
    const a = await add(5000, daysFromNow(-40), 'food', 'Chewy');
    await add(30000, daysFromNow(-10), 'vet_visits', 'Maple Animal Hospital');
    await add(2500, daysFromNow(-1), 'grooming', 'Suds & Paws');
    const upd = await call(expense.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: a.json.id },
      body: { amountCents: 5400, paymentNotes: 'Autoship' },
    });
    expect(upd.json).toMatchObject({
      amountCents: 5400,
      paymentNotes: 'Autoship',
      provider: 'Chewy',
    });
    expect(
      (await get(expenses.GET, h.owner, '/x?q=maple')).json.data.map((e: Json) => e.provider),
    ).toEqual(['Maple Animal Hospital']);
    expect(
      (await get(expenses.GET, h.owner, '/x?sort=amount_desc')).json.data.map(
        (e: Json) => e.amountCents,
      ),
    ).toEqual([30000, 5400, 2500]);
    expect((await get(expenses.GET, h.owner, `/x?from=${daysFromNow(-15)}`)).json.total).toBe(2);
    expect(
      (await get(expenses.GET, h.owner, `/x?categoryId=${h.cat('grooming')}`)).json.actualCents,
    ).toBe(2500);
    // Custom categories.
    const c = await call(categories.POST, { user: h.owner, body: { name: 'Training' } });
    expect(c.status).toBe(201);
    expect(c.json).toMatchObject({ name: 'Training', isSystem: false });
    expect(
      (await call(categories.POST, { user: h.owner, body: { name: 'training' } })).status,
    ).toBe(409);
    expect(
      (
        await call(expenses.POST, {
          user: h.owner,
          body: { petId: h.petId, amountCents: 9000, spentOn: today(), categoryId: c.json.id },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await call(category.PATCH, {
          user: h.owner,
          method: 'PATCH',
          params: { id: c.json.id },
          body: { archived: true },
        })
      ).json.archived,
    ).toBe(true);
    expect(
      (
        await call(category.PATCH, {
          user: h.owner,
          method: 'PATCH',
          params: { id: h.cat('food') },
          body: { archived: true },
        })
      ).status,
    ).toBe(404);
    // Another household's category can't be used.
    const other = await household('plus');
    expect(
      (
        await call(expenses.POST, {
          user: other.owner,
          body: { petId: other.petId, amountCents: 100, spentOn: today(), categoryId: c.json.id },
        })
      ).status,
    ).toBe(422);
    // Delete.
    expect(
      (await call(expense.DELETE, { user: h.owner, method: 'DELETE', params: { id: a.json.id } }))
        .status,
    ).toBe(200);
    expect((await get(expense.GET, h.owner, '/x', { id: a.json.id })).status).toBe(404);
    expect((await get(expense.GET, other.owner, '/x', { id: upd.json.id })).status).toBe(404);
  });

  it('T-FIN-03: totals by category, pet and month — estimates never count as spent; CSV and PDF', async () => {
    const h = await household('plus');
    const second = await call(pets.POST, {
      user: h.owner,
      body: { name: 'Pickle', species: 'cat' },
    });
    const add = (
      petId: string | null,
      amountCents: number,
      slug: string,
      kind = 'actual',
      spentOn = today(),
      description?: string,
    ) =>
      call(expenses.POST, {
        user: h.owner,
        body: { petId, amountCents, spentOn, categoryId: h.cat(slug), kind, description },
      });
    await add(h.petId, 10000, 'vet_visits');
    await add(h.petId, 5000, 'food', 'actual', daysFromNow(-35));
    await add(second.json.id, 7000, 'vet_visits');
    await add(null, 2000, 'supplies', 'actual', today(), '=HYPERLINK("http://evil")');
    await add(h.petId, 99900, 'emergency_care', 'estimated', today());
    await add(h.petId, 11100, 'emergency_care', 'estimated', daysFromNow(20)); // after the period
    const s = await get(summary.GET, h.owner, '/x');
    expect(s.json).toMatchObject({
      actualCents: 24000,
      estimatedCents: 99900,
      count: 5,
      upcomingEstimatedCents: 11100,
      upcomingCount: 1,
    });
    expect(s.json.byMonth).toHaveLength(12);
    expect(s.json.byCategory.find((r: Json) => r.label === 'Vet visits')).toMatchObject({
      actualCents: 17000,
      count: 2,
    });
    expect(s.json.byPet.find((r: Json) => r.key === 'shared')).toMatchObject({
      label: 'Shared',
      actualCents: 2000,
    });
    expect(s.json.byPet.find((r: Json) => r.label === 'Pickle').actualCents).toBe(7000);
    const juni = await get(summary.GET, h.owner, `/x?petId=${h.petId}`);
    expect(juni.json.actualCents).toBe(15000);
    const csv = await get(exportRoute.GET, h.owner, '/x?format=csv');
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    const text = new TextDecoder().decode(csv.bytes);
    expect(text.split('\r\n')[0]).toBe(
      'Date,Pet,Category,Paid or estimated,Amount,Currency,Provider,Description,Payment notes,Receipt,Added by',
    );
    expect(text).toContain(`'=HYPERLINK(""http://evil"")`);
    expect(text).toContain('Estimated,999.00');
    const pdf = await get(exportRoute.GET, h.owner, '/x?format=pdf');
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('Ready to add: a confirmed invoice becomes an expense once, and comes back if the expense is deleted', async () => {
    const h = await household('plus');
    const doc = await confirmedDoc(h, {
      type: 'vet_invoice',
      title: 'Invoice Nov 2',
      date: daysFromNow(-5),
      totals: { total: 184.5, amount_paid: 184.5 },
      lines: [
        { description: 'Exam', amount: 65 },
        { description: 'Cytology - ear', amount: 119.5 },
      ],
    });
    const r = await get(ready.GET, h.owner, '/x');
    expect(r.json.data).toEqual([
      expect.objectContaining({
        documentId: doc,
        kind: 'expense',
        petName: 'Juniper',
        suggestion: expect.objectContaining({
          amountCents: 18450,
          provider: 'Maple Animal Hospital',
          lineCount: 2,
        }),
      }),
    ]);
    // Explaining the bill in Vet Bill Rescue doesn't use it up: it's still offered as an expense.
    const explained = await call(estimates.POST, {
      user: h.owner,
      body: { petId: h.petId, docKind: 'final_invoice', fromReadyDocumentId: doc, items: [] },
    });
    expect(explained.json).toMatchObject({ totalCents: 18450 });
    expect(explained.json.items).toHaveLength(2);
    expect((await get(ready.GET, h.owner, '/x')).json.data).toHaveLength(1);
    const e = await call(expenses.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        amountCents: 18450,
        spentOn: daysFromNow(-5),
        categoryId: h.cat('vet_visits'),
        fromReadyDocumentId: doc,
      },
    });
    expect(e.status, JSON.stringify(e.json)).toBe(201);
    expect(e.json).toMatchObject({
      provenance: 'document_confirmed',
      receiptDocumentId: doc,
      receiptTitle: 'Invoice Nov 2',
    });
    expect((await get(ready.GET, h.owner, '/x')).json.data).toEqual([]);
    // The same document can't become two paid expenses.
    expect(
      (
        await call(expenses.POST, {
          user: h.owner,
          body: {
            petId: h.petId,
            amountCents: 1,
            spentOn: today(),
            categoryId: h.cat('vet_visits'),
            fromReadyDocumentId: doc,
          },
        })
      ).status,
    ).toBe(409);
    await call(expense.DELETE, { user: h.owner, method: 'DELETE', params: { id: e.json.id } });
    expect((await get(ready.GET, h.owner, '/x')).json.data).toHaveLength(1);
    expect(
      (await call(ready.POST, { user: h.owner, body: { documentId: doc, kind: 'money' } })).status,
    ).toBe(200);
    expect((await get(ready.GET, h.owner, '/x')).json.data).toEqual([]);
  });
});

// ════════════════════════════ Insurance ════════════════════════════
describe('Insurance', () => {
  it('T-FIN-04: policies — plan, permissions, renewal reminder on the calendar, delete', async () => {
    const plus = await household('plus');
    const gated = await call(policies.POST, {
      user: plus.owner,
      body: { petId: plus.petId, insurerName: 'Acme Pet' },
    });
    expect(gated.status).toBe(402);
    expect(gated.json.error.message).toMatch(/Family plan/);

    const h = await household('family');
    const renew = daysFromNow(10);
    const p = await call(policies.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        insurerName: 'Acme Pet',
        planName: 'Accident & Illness',
        policyNumber: 'AP-77',
        premiumCents: 4599,
        premiumInterval: 'monthly',
        deductibleCents: 25000,
        deductibleType: 'annual',
        reimbursementRatePct: 80,
        startDate: daysFromNow(-355),
        renewalDate: renew,
        renewalLeadDays: 7,
      },
    });
    expect(p.status, JSON.stringify(p.json)).toBe(201);
    expect(p.json).toMatchObject({
      insurerName: 'Acme Pet',
      remindRenewal: true,
      premiumCents: 4599,
      reimbursementRatePct: 80,
      petName: 'Juniper',
    });
    const [rem] = await db()<
      { category: string; source_type: string; active: boolean; lead_minutes: number[] }[]
    >`
      select category::text, source_type, active, lead_minutes from public.reminders where source_id = ${p.json.id}`;
    expect(rem).toMatchObject({
      category: 'money',
      source_type: 'insurance_renewal',
      active: true,
      lead_minutes: [7 * 1440],
    });
    const cal = await get(
      calendar.GET,
      h.owner,
      `/x?from=${daysFromNow(9)}T00:00:00Z&to=${daysFromNow(12)}T00:00:00Z`,
    );
    expect(cal.json.data.find((i: Json) => i.title === 'Insurance renews: Acme Pet')).toMatchObject(
      { link: `/wallet/insurance?policy=${p.json.id}`, canEdit: false, canComplete: false },
    );
    expect(
      (
        await call(policies.POST, {
          user: h.owner,
          body: { petId: h.petId, insurerName: 'X', premiumCents: 100 },
        })
      ).status,
    ).toBe(422);

    // Without "view insurance" nothing shows — not even the renewal on the calendar.
    const care = await member(h, 'caregiver', { view_expenses: true });
    expect((await get(policies.GET, care, '/x')).json.data).toEqual([]);
    expect(
      (
        await get(
          calendar.GET,
          care,
          `/x?from=${daysFromNow(9)}T00:00:00Z&to=${daysFromNow(12)}T00:00:00Z`,
        )
      ).json.data.some((i: Json) => /Insurance/.test(i.title)),
    ).toBe(false);
    const fam = await member(h, 'family', { view_expenses: true, view_insurance: true });
    expect((await get(policies.GET, fam, '/x')).json.data[0].canEdit).toBe(false);

    const off = await call(policy.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: p.json.id },
      body: { remindRenewal: false, notes: 'Called them' },
    });
    expect(off.json).toMatchObject({ remindRenewal: false, notes: 'Called them' });
    expect(
      (await call(policy.DELETE, { user: h.owner, method: 'DELETE', params: { id: p.json.id } }))
        .status,
    ).toBe(200);
    expect((await db()`select 1 from public.reminders where source_id = ${p.json.id}`).length).toBe(
      0,
    );
  });

  it('T-FIN-05: claim pack — documents in order, cover with checklist and index, other pets refused', async () => {
    const h = await household('family');
    const p = await call(policies.POST, {
      user: h.owner,
      body: { petId: h.petId, insurerName: 'Acme Pet', policyNumber: 'AP-9' },
    });
    const c = await call(claims.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        policyId: p.json.id,
        title: 'Ear infection',
        incidentDate: daysFromNow(-6),
        claimedAmountCents: 18450,
      },
    });
    expect(c.status, JSON.stringify(c.json)).toBe(201);
    const inv = await confirmedDoc(h, {
      type: 'vet_invoice',
      title: 'Invoice',
      date: daysFromNow(-5),
      pages: 2,
    });
    const rec = await confirmedDoc(h, {
      type: 'visit_summary',
      title: 'Visit notes',
      date: daysFromNow(-6),
      pages: 3,
    });
    // An image document too.
    const imgId = crypto.randomUUID();
    const png = await sharp({
      create: { width: 200, height: 260, channels: 3, background: '#88aa99' },
    })
      .png()
      .toBuffer();
    await store.put('pet-documents', `${h.householdId}/${imgId}.png`, png, 'image/png');
    await db()`insert into public.pet_documents (id, household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256, document_type, document_date, status)
               values (${imgId}, ${h.householdId}, ${h.petId}, 'Prescription photo', 'rx.png', 'image/png', ${png.length}, ${`${h.householdId}/${imgId}.png`}, ${'c'.repeat(64)}, 'prescription', ${daysFromNow(-5)}, 'confirmed')`;
    const cands = await get(claimDocs.GET, h.owner, '/x', { id: c.json.id });
    expect(cands.json.data.find((d: Json) => d.documentId === inv).suggestedRole).toBe('invoice');
    expect(cands.json.data.find((d: Json) => d.documentId === imgId).suggestedRole).toBe(
      'prescription',
    );
    const set = await call(claimDocs.PUT, {
      user: h.owner,
      method: 'PUT',
      params: { id: c.json.id },
      body: {
        order: 'chronological',
        documents: [
          { documentId: inv, role: 'invoice' },
          { documentId: rec, role: 'medical_record' },
          { documentId: imgId, role: 'prescription' },
        ],
      },
    });
    expect(set.status, JSON.stringify(set.json)).toBe(200);
    expect(set.json.documents.map((d: Json) => d.title)).toEqual([
      'Visit notes',
      'Invoice',
      'Prescription photo',
    ]);
    const pack = await get(claimPack.GET, h.owner, '/x', { id: c.json.id });
    expect(pack.status).toBe(200);
    expect(pack.headers.get('content-disposition')).toMatch(/Claim pack - Ear infection\.pdf/);
    const doc = await PDFDocument.load(pack.bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1 + 3 + 2 + 1);
    // Another pet's document is refused.
    const other = await call(pets.POST, {
      user: h.owner,
      body: { name: 'Pickle', species: 'cat' },
    });
    const otherDoc = await confirmedDoc(
      { ...h, petId: other.json.id },
      { type: 'vet_invoice', title: 'Pickle invoice', date: today() },
    );
    expect(
      (
        await call(claimDocs.PUT, {
          user: h.owner,
          method: 'PUT',
          params: { id: c.json.id },
          body: { documents: [{ documentId: otherDoc, role: 'invoice' }] },
        })
      ).status,
    ).toBe(422);
    // Status tracking.
    const s = await call(claim.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: c.json.id },
      body: { status: 'partially_approved', reimbursedAmountCents: 12000 },
    });
    expect(s.json).toMatchObject({ status: 'partially_approved', reimbursedAmountCents: 12000 });
    const empty = await call(claims.POST, {
      user: h.owner,
      body: { petId: h.petId, title: 'Nothing yet' },
    });
    expect((await get(claimPack.GET, h.owner, '/x', { id: empty.json.id })).status).toBe(422);
  });
});

// ════════════════════════════ Vet Bill Rescue ════════════════════════════
function fakeAi(
  items: { line: number; explanation: string; confident: boolean }[],
): AiProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async structured<T>(req: { content: { type: string; text?: string }[] }) {
      calls.push(req.content.map((c) => c.text ?? '').join('\n'));
      return {
        data: { items } as T,
        usage: { inputTokens: 100, outputTokens: 50, cachedTokens: 0 },
        model: 'test-model',
      };
    },
    async *stream() {
      throw new Error('not used');
    },
    async embed() {
      throw new Error('not used');
    },
  };
}

describe('Vet Bill Rescue', () => {
  it('T-FIN-06: an estimate from a confirmed document, explained safely (glossary, then AI with a safety check)', async () => {
    const free = await household('free');
    expect(
      (
        await call(estimates.POST, {
          user: free.owner,
          body: { petId: free.petId, docKind: 'estimate', items: [] },
        })
      ).status,
    ).toBe(402);

    const h = await household('plus');
    const doc = await confirmedDoc(h, {
      type: 'vet_estimate',
      title: 'Dental estimate',
      date: daysFromNow(-2),
      clinic: 'Maple Animal Hospital',
      totals: {
        total: 1093,
        payment_terms: '50% deposit at drop-off',
        exclusions: 'Extractions not included',
      },
      lines: [
        { description: 'Pre-anesthetic blood panel', amount: 145 },
        { description: 'Anesthesia per 30 min', amount: 210 },
        { description: 'Dental cleaning', amount: 380 },
        { description: 'Dental x-rays', amount: 240 },
        { description: 'ZQX-12', amount: 75 },
        { description: 'PKG', amount: 43 },
      ],
    });
    expect((await get(ready.GET, h.owner, '/x')).json.data[0].kind).toBe('estimate');
    expect((await get(billDocs.GET, h.owner, '/x')).json.data).toEqual([
      expect.objectContaining({
        documentId: doc,
        docKind: 'estimate',
        lineCount: 6,
        petName: 'Juniper',
      }),
    ]);
    const e = await call(estimates.POST, {
      user: h.owner,
      body: { petId: h.petId, docKind: 'estimate', fromReadyDocumentId: doc, items: [] },
    });
    expect(e.status, JSON.stringify(e.json)).toBe(201);
    expect(e.json).toMatchObject({
      clinicName: 'Maple Animal Hospital',
      totalCents: 109300,
      provenance: 'document_confirmed',
      documentId: doc,
    });
    expect(e.json.items.map((i: Json) => i.category)).toEqual([
      'diagnostics_lab',
      'anesthesia',
      'procedure',
      'imaging',
      'other',
      'other',
    ]);
    expect(e.json).toMatchObject({
      paymentTerms: '50% deposit at drop-off',
      exclusions: 'Extractions not included',
    });
    expect(e.json.totalsCheck.matches).toBe(true);
    // Once opened, it isn't offered again.
    expect((await get(billDocs.GET, h.owner, '/x')).json.data).toEqual([]);

    // Glossary only.
    const g = await call(analysis.POST, { user: h.owner, params: { id: e.json.id }, body: {} });
    expect(g.status).toBe(200);
    expect(g.json.method).toBe('glossary');
    expect(g.json.explanations[0].plainEnglish).toMatch(
      /^This appears to be: Blood tests done before anesthesia/,
    );
    expect(
      g.json.explanations.filter((x: Json) => x.unclear).map((x: Json) => x.description),
    ).toEqual(['ZQX-12', 'PKG']);

    // AI for the two unknown lines — needs consent; one reply is unsafe and is dropped.
    const ai = fakeAi([
      {
        line: 5,
        explanation: 'This appears to be an internal code for a dental supply kit.',
        confident: false,
      },
      {
        line: 6,
        explanation:
          'This appears to be a package fee — honestly it is probably unnecessary and you could skip it.',
        confident: true,
      },
    ]);
    setAiProviderForTests(ai);
    const noConsent = await call(analysis.POST, {
      user: h.owner,
      params: { id: e.json.id },
      body: { useAi: true },
    });
    expect(noConsent.status).toBe(403);
    expect(noConsent.json.error.message).toMatch(/Turn on AI processing/);
    await db()`update public.profiles set privacy_prefs = privacy_prefs || jsonb_build_object('ai_processing_consent_at', now()) where id = ${h.owner}`;
    const a = await call(analysis.POST, {
      user: h.owner,
      params: { id: e.json.id },
      body: { useAi: true },
    });
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    expect(ai.calls[0]).toBe('5. ZQX-12\n6. PKG'); // only the wording of unknown lines — no names, no amounts
    expect(a.json.method).toBe('ai');
    expect(a.json.safety.replaced).toBe(1);
    expect(a.json.explanations[4]).toMatchObject({
      source: 'ai',
      unclear: true,
      plainEnglish: 'This appears to be an internal code for a dental supply kit.',
    });
    expect(a.json.explanations[5]).toMatchObject({ source: 'none', plainEnglish: null });
    expect(JSON.stringify(a.json)).not.toMatch(/unnecessary/);
    const [log] = await db()<
      { feature: string; status: string }[]
    >`select feature, status from public.ai_usage_logs where household_id = ${h.householdId} order by created_at desc limit 1`;
    expect(log).toEqual({ feature: 'bill_explain', status: 'ok' });
    expect((await get(analysis.GET, h.owner, '/x', { id: e.json.id })).json.data.id).toBe(
      a.json.id,
    );

    // The final invoice compared with the estimate.
    const inv = await call(estimates.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        docKind: 'final_invoice',
        clinicName: 'Maple Animal Hospital',
        relatedEstimateId: e.json.id,
        totalCents: 131300,
        items: [
          { description: 'Pre-anesthetic blood panel', amountCents: 14500 },
          { description: 'Anesthesia per 30 min', amountCents: 31500 },
          { description: 'Dental cleaning', amountCents: 38000 },
          { description: 'Dental x-rays', amountCents: 24000 },
          { description: 'Extraction - simple', amountCents: 12000 },
          { description: 'Carprofen 75mg tabs', amountCents: 4300 },
          { description: 'ZQX-12', amountCents: 7500 },
        ],
      },
    });
    const d = await call(analysis.POST, { user: h.owner, params: { id: inv.json.id }, body: {} });
    expect(d.json.diff.differenceCents).toBe(22000);
    expect(
      d.json.diff.rows
        .filter((r: Json) => r.status === 'invoice_only')
        .map((r: Json) => r.invoiceLine.description),
    ).toEqual(['Extraction - simple', 'Carprofen 75mg tabs']);
    expect(d.json.diff.summary).toMatch(/Care plans often change/);
    // The printable summary.
    const pdf = await get(estSummary.GET, h.owner, '/x', { id: e.json.id });
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    // A caregiver can't see any of it.
    await db()`update public.subscriptions set plan_code = 'family' where household_id = ${h.householdId}`;
    const care = await member(h, 'caregiver', {});
    expect((await get(estimate.GET, care, '/x', { id: e.json.id })).status).toBe(404);
  });

  it('T-FIN-07: comparing estimates side by side, with questions to ask', async () => {
    const h = await household('plus');
    const mk = (
      clinic: string,
      items: {
        description: string;
        amountCents?: number;
        amountLowCents?: number;
        amountHighCents?: number;
      }[],
      extra: Record<string, unknown> = {},
    ) =>
      call(estimates.POST, {
        user: h.owner,
        body: { petId: h.petId, docKind: 'estimate', clinicName: clinic, items, ...extra },
      });
    const a = await mk(
      'Clinic A',
      [
        { description: 'Exam', amountCents: 6500 },
        { description: 'Canine neuter', amountCents: 45000 },
        { description: 'Anesthesia', amountCents: 21000 },
        { description: 'Carprofen 75mg', amountCents: 3000 },
      ],
      { totalCents: 75500 },
    );
    const b = await mk(
      'Clinic B',
      [{ description: 'Canine neuter', amountLowCents: 35000, amountHighCents: 52000 }],
      { totalLowCents: 35000, totalHighCents: 52000, exclusions: 'Medications to go home' },
    );
    const c = await call(comparisons.POST, {
      user: h.owner,
      body: { petId: h.petId, title: 'Neuter quotes', estimateIds: [a.json.id, b.json.id] },
    });
    expect(c.status, JSON.stringify(c.json)).toBe(201);
    expect(c.json.result.estimates.map((e: Json) => e.label)).toEqual([
      'Clinic A · Estimate',
      'Clinic B · Estimate',
    ]);
    expect(c.json.result.rows.find((r: Json) => r.category === 'anesthesia')).toMatchObject({
      differsInScope: true,
    });
    expect(c.json.result.totals[1]).toMatchObject({ lowCents: 35000, highCents: 52000 });
    expect(c.json.result.missingDetails[1]).toEqual(
      expect.arrayContaining(['Surgery is listed without a separate anesthesia line.']),
    );
    expect(c.json.result.notice).toMatch(/not necessarily medically equivalent/);
    expect(JSON.stringify(c.json)).not.toMatch(/\b(best|recommended|cheapest)\b/i);
    expect(
      (
        await call(comparisons.POST, {
          user: h.owner,
          body: { petId: h.petId, estimateIds: [a.json.id] },
        })
      ).status,
    ).toBe(422);

    const q = await get(cmpQuestions.GET, h.owner, '/x', { id: c.json.id });
    expect(q.status).toBe(200);
    expect(q.json.questions.some((x: Json) => /anesthesia included/.test(x.text))).toBe(true);
    expect(q.json.questions.some((x: Json) => /higher end of the range/.test(x.text))).toBe(true);
    const mine = {
      id: 'mine1',
      topic: 'custom',
      text: 'Can we schedule it for a weekday morning?',
      why: null,
      source: 'owner',
      answered: false,
      answerNote: null,
    };
    const answered = { ...q.json.questions[0], answered: true, answerNote: 'Yes, fully itemized.' };
    const saved = await call(qList.PUT, {
      user: h.owner,
      method: 'PUT',
      params: { id: q.json.id },
      body: { questions: [answered, mine] },
    });
    expect(saved.json.questions).toHaveLength(2);
    const refreshed = await call(qRefresh.POST, { user: h.owner, params: { id: q.json.id } });
    expect(refreshed.json.questions[0]).toMatchObject({
      answered: true,
      answerNote: 'Yes, fully itemized.',
    });
    expect(refreshed.json.questions.some((x: Json) => x.id === 'mine1')).toBe(true);
    expect(refreshed.json.questions.length).toBeGreaterThan(5);
    const eq = await get(estQuestions.GET, h.owner, '/x', { id: a.json.id });
    expect(eq.json.contextType).toBe('estimate');
    // Deleting an estimate removes comparisons that would drop below two.
    await call(estimate.DELETE, { user: h.owner, method: 'DELETE', params: { id: b.json.id } });
    expect((await get(comparison.GET, h.owner, '/x', { id: c.json.id })).status).toBe(404);
  });

  it('T-FIN-08: assistance finder by ZIP (verified listings only), applications tracked on every plan', async () => {
    const tag = Date.now().toString(36);
    const ins = (slug: string, o: Record<string, unknown>) =>
      db()`insert into public.financial_assistance_programs ${db()({
        slug: `${slug}-${tag}`,
        name: `${o.name} ${tag}`,
        organization: 'Test Org',
        program_type: o.type ?? 'nonprofit_assistance',
        description: 'Helps with vet bills.',
        website_url: 'https://example.org',
        coverage_scope: o.scope,
        service_states: (o.states as string[]) ?? [],
        latitude: o.lat ?? null,
        longitude: o.lon ?? null,
        service_radius_miles: o.radius ?? null,
        city: o.city ?? null,
        state: o.state ?? null,
        species: (o.species as string[]) ?? ['dog', 'cat'],
        application_requirements: 'Proof of income and your vet’s estimate',
        source_urls: ['https://example.org/source'],
        status: o.status ?? 'active',
        last_verified_at: o.status === 'unverified' ? null : new Date(),
      })} returning id`;
    const [nat] = await ins('national', { name: 'National Fund', scope: 'national' });
    await ins('ma-only', { name: 'MA Cats', scope: 'state', states: ['MA'], species: ['cat'] });
    await ins('boston-hosp', {
      name: 'Boston Teaching Hospital',
      type: 'teaching_hospital',
      scope: 'regional',
      lat: 42.29,
      lon: -71.69,
      radius: 200,
      city: 'North Grafton',
      state: 'MA',
      states: ['MA'],
    });
    await ins('hidden', { name: 'Unverified Fund', scope: 'national', status: 'unverified' });

    const h = await household('free'); // the finder and applications are free
    const cambridge = await get(search.GET, h.owner, '/x?zip=02139');
    expect(cambridge.status, JSON.stringify(cambridge.json)).toBe(200);
    const names = cambridge.json.results
      .map((r: Json) => r.name)
      .filter((n: string) => n.endsWith(tag));
    // Grouped by kind of help (nonprofit funds before teaching hospitals), then by distance and name.
    expect(names).toEqual([
      `MA Cats ${tag}`,
      `National Fund ${tag}`,
      `Boston Teaching Hospital ${tag}`,
    ]);
    expect(cambridge.json.place).toMatchObject({ state: 'MA' });
    expect(
      cambridge.json.results.find((r: Json) => r.name === `Boston Teaching Hospital ${tag}`)
        .distanceMiles,
    ).toBeLessThan(50);
    expect(cambridge.json.attribution).toMatch(/GeoNames/);
    expect(cambridge.json.notice).toMatch(/change often/);
    const sf = await get(search.GET, h.owner, '/x?zip=94103');
    expect(sf.json.results.map((r: Json) => r.name).filter((n: string) => n.endsWith(tag))).toEqual(
      [`National Fund ${tag}`],
    );
    expect(
      (await get(search.GET, h.owner, '/x?zip=02139&species=dog')).json.results.some(
        (r: Json) => r.name === `MA Cats ${tag}`,
      ),
    ).toBe(false);
    expect(
      (await get(search.GET, h.owner, '/x?zip=02139&types=teaching_hospital')).json.results.every(
        (r: Json) => r.programType === 'teaching_hospital',
      ),
    ).toBe(true);
    expect((await get(search.GET, h.owner, '/x?zip=00000')).status).toBe(422);
    expect((await get(search.GET, h.owner, '/x?zip=abc')).status).toBe(422);
    expect(JSON.stringify((await get(search.GET, h.owner, '/x?zip=02139')).json)).not.toContain(
      'Unverified Fund',
    );
    expect(
      (
        await call(programReport.POST, {
          user: h.owner,
          params: { id: nat!.id },
          body: { kind: 'wrong_contact', note: 'Phone changed' },
        })
      ).status,
    ).toBe(201);

    // Applications.
    const app = await call(applications.POST, {
      user: h.owner,
      body: { programId: nat!.id, petId: h.petId, amountRequestedCents: 50000 },
    });
    expect(app.status, JSON.stringify(app.json)).toBe(201);
    expect(app.json).toMatchObject({
      status: 'saved',
      program: { name: `National Fund ${tag}`, fromDirectory: true },
    });
    expect(app.json.checklist.map((c: Json) => c.label)).toEqual(
      expect.arrayContaining([
        'Gather proof of income or benefits',
        'Fill in and send the application yourself',
      ]),
    );
    const follow = daysFromNow(14);
    const upd = await call(application.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: app.json.id },
      body: {
        status: 'submitted',
        appliedOn: today(),
        followUpOn: follow,
        checklist: app.json.checklist.map((c: Json, i: number) => ({ ...c, done: i < 2 })),
      },
    });
    expect(upd.json).toMatchObject({
      status: 'submitted',
      followUpOn: follow,
      remindFollowUp: true,
    });
    const [rem] = await db()<{ source_type: string; category: string; recipients: string[] }[]>`
      select source_type, category::text, recipients from public.reminders where source_id = ${app.json.id}`;
    expect(rem).toMatchObject({
      source_type: 'assistance_followup',
      category: 'money',
      recipients: [h.owner],
    });
    const doc = await confirmedDoc(h, {
      type: 'vet_estimate',
      title: 'Estimate for TPLO',
      date: today(),
      pages: 2,
    });
    const withDocs = await call(appDocs.PUT, {
      user: h.owner,
      method: 'PUT',
      params: { id: app.json.id },
      body: { documents: [{ documentId: doc, role: 'estimate' }] },
    });
    expect(withDocs.json.documents).toEqual([
      expect.objectContaining({ title: 'Estimate for TPLO', role: 'estimate' }),
    ]);
    const pack = await get(appPack.GET, h.owner, '/x', { id: app.json.id });
    expect(pack.headers.get('content-type')).toBe('application/pdf');
    expect((await PDFDocument.load(pack.bytes)).getPageCount()).toBeGreaterThanOrEqual(3);
    const done = await call(application.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: app.json.id },
      body: { status: 'approved', amountReceivedCents: 30000 },
    });
    expect(done.json.remindFollowUp).toBe(false); // closed applications stop reminding
    // A program you type in yourself.
    const custom = await call(applications.POST, {
      user: h.owner,
      body: { customProgram: { name: 'Local breed rescue fund' } },
    });
    expect(custom.json.program).toMatchObject({
      name: 'Local breed rescue fund',
      fromDirectory: false,
    });
    expect((await call(applications.POST, { user: h.owner, body: {} })).status).toBe(422);
    // The directory snapshot survives later edits to the listing.
    await db()`update public.financial_assistance_programs set name = 'Renamed' where id = ${nat!.id}`;
    expect((await get(application.GET, h.owner, '/x', { id: app.json.id })).json.program.name).toBe(
      `National Fund ${tag}`,
    );
    await db()`update public.financial_assistance_programs set name = ${`National Fund ${tag}`} where id = ${nat!.id}`;
  });

  it('out-of-pocket plan from linked estimate, claim and assistance; the Vet Bill Rescue home', async () => {
    const h = await household('family');
    const e = await call(estimates.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        docKind: 'estimate',
        totalLowCents: 300000,
        totalHighCents: 420000,
        items: [],
      },
    });
    const c = await call(cases.POST, {
      user: h.owner,
      body: { petId: h.petId, title: 'Knee surgery', estimateId: e.json.id },
    });
    expect(c.status, JSON.stringify(c.json)).toBe(201);
    expect(c.json.outOfPocket).toMatchObject({
      remainingCents: 420000,
      remainingBasis: 'estimate',
      estimated: { source: 'linked_estimate' },
    });
    const inv = await call(estimates.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        docKind: 'final_invoice',
        totalCents: 395000,
        relatedEstimateId: e.json.id,
        items: [],
      },
    });
    const claimRes = await call(claims.POST, {
      user: h.owner,
      body: { petId: h.petId, title: 'Knee', reimbursedAmountCents: 250000, status: 'paid' },
    });
    const updated = await call(cases.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        title: 'Knee 2',
        estimateId: e.json.id,
        finalInvoiceId: inv.json.id,
        insuranceClaimId: claimRes.json.id,
        assistanceReceivedCents: 50000,
      },
    });
    expect(updated.json.outOfPocket).toMatchObject({
      remainingCents: 95000,
      remainingBasis: 'confirmed',
      billed: { source: 'linked_invoice' },
      insuranceReimbursed: { source: 'linked_claim' },
      assistanceReceived: { source: 'you_entered' },
    });
    const other = await household('family');
    expect(
      (
        await call(cases.POST, {
          user: other.owner,
          body: { petId: other.petId, title: 'x', estimateId: e.json.id },
        })
      ).status,
    ).toBe(422);
    const o = await get(overview.GET, h.owner, '/x');
    expect(o.json).toMatchObject({ planAllows: { vetBillRescue: true, assistanceFinder: true } });
    expect(o.json.estimates).toHaveLength(2);
    expect(o.json.cases).toHaveLength(2);
  });
});

// ════════════════════════════ Cost forecast ════════════════════════════
describe('Cost forecast', () => {
  it('pre-fills from real records, leaves unknown costs blank, sums by month and compares with spending', async () => {
    const h = await household('family');
    await call(policies.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        insurerName: 'Acme Pet',
        premiumCents: 4500,
        premiumInterval: 'monthly',
      },
    });
    await db()`insert into public.medications (household_id, pet_id, name, dosage_text, frequency_text) values (${h.householdId}, ${h.petId}, 'Apoquel', '1 tablet', 'daily')`;
    await call(expenses.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        kind: 'estimated',
        amountCents: 80000,
        spentOn: daysFromNow(40),
        categoryId: h.cat('vet_visits'),
        description: 'Dental cleaning',
      },
    });
    await call(expenses.POST, {
      user: h.owner,
      body: { petId: h.petId, amountCents: 6000, spentOn: today(), categoryId: h.cat('food') },
    });
    const f = await call(forecasts.POST, { user: h.owner, body: {} });
    expect(f.status, JSON.stringify(f.json)).toBe(201);
    expect(f.json.items.map((i: Json) => [i.source, i.label, i.amountCents])).toEqual(
      expect.arrayContaining([
        ['insurance_premium', 'Acme Pet premium', 4500],
        ['known_upcoming', 'Dental cleaning', 80000],
      ]),
    );
    expect(f.json.items.some((i: Json) => i.source === 'medication')).toBe(false); // no price known
    expect(f.json.months).toHaveLength(12);
    expect(f.json.estimatedTotalCents).toBe(4500 * 12 + 80000);
    expect(f.json.months[0].actualCents).toBe(6000);
    const sugg = await get(forecastSugg.GET, h.owner, '/x', { id: f.json.id });
    expect(sugg.json.data).toEqual([
      expect.objectContaining({ source: 'medication', label: 'Apoquel', amountCents: null }),
    ]);
    const add = await call(forecastItems.POST, {
      user: h.owner,
      params: { id: f.json.id },
      body: {
        petId: h.petId,
        categoryId: h.cat('medication'),
        label: 'Apoquel',
        amountCents: 9000,
        frequency: 'monthly',
        startsOn: today(),
        source: 'medication',
        sourceId: sugg.json.data[0].sourceId,
      },
    });
    expect(add.json.estimatedTotalCents).toBe((4500 + 9000) * 12 + 80000);
    expect((await get(forecastSugg.GET, h.owner, '/x', { id: f.json.id })).json.data).toEqual([]);
    const longer = await call(forecast.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: f.json.id },
      body: { horizonMonths: 24 },
    });
    expect(longer.json.months).toHaveLength(24);
    const free = await household('free');
    expect((await call(forecasts.POST, { user: free.owner, body: {} })).status).toBe(402);
  });
});

// ════════════════════════════ Directory editing ════════════════════════════
describe('Assistance directory editing', () => {
  it('only editors, only after a fresh password check; verifying makes a listing visible, editing hides it again', async () => {
    const h = await household('free');
    expect((await get(adminPrograms.GET, h.owner, '/x')).status).toBe(404);
    const editor = await createUser(uniqueEmail('editor'));
    await db()`insert into public.app_admins (user_id, role) values (${editor}, 'directory_editor')`;
    const list = await get(adminPrograms.GET, editor, '/x?status=unverified');
    expect(list.json.data.some((p: Json) => p.slug === 'redrover-relief-urgent-care')).toBe(true); // seeded candidate
    const slug = `zz-test-${Date.now().toString(36)}`;
    const body = {
      slug,
      name: 'ZZ Test Fund',
      organization: 'ZZ',
      programType: 'nonprofit_assistance',
      description: 'Test',
      websiteUrl: 'https://example.org/zz',
      coverageScope: 'national',
      sourceUrls: ['https://example.org/zz'],
    };
    const noReauth = await call(adminPrograms.POST, { user: editor, body });
    expect(noReauth.status).toBe(403);
    expect(noReauth.json.error.code).toBe('REAUTH_REQUIRED');
    const [u] = await db()<{ email: string }[]>`select email from auth.users where id = ${editor}`;
    await markReauthenticated({ userId: editor, email: u!.email, via: 'cookie' });
    const created = await call(adminPrograms.POST, { user: editor, body });
    expect(created.json).toMatchObject({ status: 'unverified', lastVerifiedAt: null });
    expect((await get(search.GET, h.owner, '/x?zip=10001&q=ZZ Test')).json.results).toEqual([]);
    const v = await call(adminStatus.POST, {
      user: editor,
      params: { id: created.json.id },
      body: { action: 'verify', notes: 'Checked website' },
    });
    expect(v.json).toMatchObject({ status: 'active', verifiedByName: expect.any(String) });
    expect(
      (await get(search.GET, h.owner, '/x?zip=10001&q=ZZ Test')).json.results.map(
        (r: Json) => r.name,
      ),
    ).toEqual(['ZZ Test Fund']);
    const edited = await call(adminProgram.PUT, {
      user: editor,
      method: 'PUT',
      params: { id: created.json.id },
      body: { ...body, description: 'Changed' },
    });
    expect(edited.json.status).toBe('unverified');
    expect((await get(search.GET, h.owner, '/x?zip=10001&q=ZZ Test')).json.results).toEqual([]);
    expect((await get(adminReports.GET, editor, '/x')).status).toBe(200);
    expect(
      (
        await call(adminStatus.POST, {
          user: h.owner,
          params: { id: created.json.id },
          body: { action: 'verify' },
        })
      ).status,
    ).toBe(404);
  });
});
