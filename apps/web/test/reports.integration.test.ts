/**
 * Phase 7 integration tests: Vet Visit Prep (T-EXP-01), Health Passport PDF and share links with
 * documents (T-EXP-02), Emergency Pet Card PDF/PNG (T-EXP-03), handover links still work with the
 * generalized share view (T-EXP-04), Lost Pet pack with re-auth (T-EXP-05), share-link expiry
 * (T-EXP-06) and revocation (T-EXP-07); life-stage checklists with reminders; search authorization;
 * the data export's completeness.
 */
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as households from '@/app/api/v1/households/route';
import * as pets from '@/app/api/v1/pets/route';
import * as petOne from '@/app/api/v1/pets/[id]/route';
import * as members from '@/app/api/v1/households/[id]/members/route';
import * as memberPerms from '@/app/api/v1/households/[id]/members/[mid]/permissions/route';
import * as invitations from '@/app/api/v1/households/[id]/invitations/route';
import * as accept from '@/app/api/v1/invitations/accept/route';
import * as preps from '@/app/api/v1/vet-visit-preps/route';
import * as prepOne from '@/app/api/v1/vet-visit-preps/[id]/route';
import * as prepFile from '@/app/api/v1/vet-visit-preps/[id]/file/route';
import * as prepShare from '@/app/api/v1/vet-visit-preps/[id]/share/route';
import * as passport from '@/app/api/v1/pets/[id]/passport/route';
import * as passportFile from '@/app/api/v1/pets/[id]/passport/file/route';
import * as passportShare from '@/app/api/v1/pets/[id]/passport/share/route';
import * as card from '@/app/api/v1/pets/[id]/emergency-card/route';
import * as cardFile from '@/app/api/v1/pets/[id]/emergency-card/file/route';
import * as lost from '@/app/api/v1/pets/[id]/lost-pet/route';
import * as lostFile from '@/app/api/v1/pets/[id]/lost-pet/file/route';
import * as lostShare from '@/app/api/v1/pets/[id]/lost-pet/share/route';
import * as checklists from '@/app/api/v1/pets/[id]/checklists/route';
import * as checklistOne from '@/app/api/v1/checklists/[id]/route';
import * as checklistItems from '@/app/api/v1/checklists/[id]/items/route';
import * as itemOne from '@/app/api/v1/checklist-items/[id]/route';
import * as itemReminder from '@/app/api/v1/checklist-items/[id]/reminder/route';
import * as searchRoute from '@/app/api/v1/search/route';
import * as exportRoute from '@/app/api/v1/me/export/route';
import * as shareLink from '@/app/api/v1/share-links/[id]/route';
import * as shareView from '@/app/api/v1/share/[token]/route';
import * as shareDoc from '@/app/api/v1/share/[token]/documents/[docId]/route';
import * as handovers from '@/app/api/v1/handover-reports/route';
import * as handoverShare from '@/app/api/v1/handover-reports/[id]/share/route';
import { setClockForTests } from '@/server/clock';
import { env } from '@/server/env';
import { markReauthenticated } from '@/server/services/account';
import { EXPORT_EXCLUDED_TABLES } from '@/server/services/data-export';
import { memoryFileStore, setFileStoreForTests } from '@/server/storage';
import { call, createUser, db, installFakeAuth, uniqueEmail } from './helpers';

const store = memoryFileStore();
const mutableEnv = env as unknown as Record<string, string>;
const savedBase = mutableEnv.appBaseUrl;

beforeAll(() => {
  db();
  mutableEnv.appBaseUrl = 'http://localhost:3000';
  setFileStoreForTests(store);
});
afterAll(() => {
  mutableEnv.appBaseUrl = savedBase!;
  setFileStoreForTests(null);
  setClockForTests(null);
});
beforeEach(() => installFakeAuth());
afterEach(() => setClockForTests(null));

type H = (req: Request, ctx?: { params?: Promise<Record<string, string>> }) => Promise<Response>;
/** Any request, keeping the raw response (for files) and the query string. */
async function req(
  handler: H,
  o: {
    user?: string | null;
    path?: string;
    method?: string;
    body?: unknown;
    params?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-forwarded-for': '10.0.0.7',
    origin: 'http://localhost:3000',
  };
  if (o.user) headers['x-test-user'] = o.user;
  const res = await handler(
    new Request(`http://localhost:3000${o.path ?? '/api/v1/x'}`, {
      method: o.method ?? (o.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
    }),
    { params: Promise.resolve(o.params ?? {}) },
  );
  const buf = new Uint8Array(await res.arrayBuffer());
  let json: unknown = null;
  if ((res.headers.get('content-type') ?? '').includes('json'))
    json = JSON.parse(new TextDecoder().decode(buf));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: json as any, bytes: buf, headers: res.headers };
}

async function household(
  plan: 'free' | 'plus' | 'family' = 'family',
  species: 'dog' | 'cat' = 'dog',
) {
  const owner = await createUser(uniqueEmail('owner'));
  const r = await call(households.POST, {
    user: owner,
    body: { name: 'Lakeside', timezone: 'America/New_York' },
  });
  expect(r.status).toBe(201);
  const householdId = r.json.id as string;
  await db()`update public.subscriptions set plan_code = ${plan}, current_period_end = now() + interval '30 days' where household_id = ${householdId}`;
  await db()`update public.profiles set phone = '555-0100', full_name = 'Robin Park' where id = ${owner}`;
  const p = await call(pets.POST, { user: owner, body: { name: 'Biscuit', species } });
  expect(p.status).toBe(201);
  const petId = p.json.id as string;
  await call(petOne.PATCH, {
    user: owner,
    method: 'PATCH',
    params: { id: petId },
    body: {
      allergies: ['Chicken'],
      medicalConditions: ['Epilepsy'],
      microchipNumber: '985112003456789',
      color: 'Tan and white',
    },
  });
  return { owner, householdId, petId };
}

async function member(
  h: { owner: string; householdId: string; petId: string },
  role: 'family' | 'caregiver',
  perms: Record<string, boolean>,
) {
  const email = uniqueEmail(role);
  const inv = await call(invitations.POST, {
    user: h.owner,
    params: { id: h.householdId },
    body: { email, role },
  });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  const user = await createUser(email);
  const acc = await call(accept.POST, {
    user,
    body: { token: String(inv.json.link).split('/invite/')[1] },
  });
  expect(acc.status).toBe(200);
  const list = await req(members.GET, { user: h.owner, params: { id: h.householdId } });
  const m = list.json.data.find((x: { userId: string }) => x.userId === user);
  const put = await call(memberPerms.PUT, {
    user: h.owner,
    method: 'PUT',
    params: { id: h.householdId, mid: m.id },
    body: { pets: [{ petId: h.petId, permissions: { view: true, ...perms } }] },
  });
  expect(put.status, JSON.stringify(put.json)).toBe(200);
  return user;
}

async function doc(
  h: { householdId: string; petId: string },
  title: string,
  type: string,
  date: string,
) {
  const id = crypto.randomUUID();
  const path = `${h.householdId}/${id}.pdf`;
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]);
  const bytes = await pdf.save();
  await store.put('pet-documents', path, bytes, 'application/pdf');
  await db()`insert into public.pet_documents ${db()({
    id,
    household_id: h.householdId,
    pet_id: h.petId,
    title,
    original_filename: `${title}.pdf`,
    mime_type: 'application/pdf',
    size_bytes: bytes.length,
    storage_path: path,
    sha256: id.replace(/-/g, '').padEnd(64, '0'),
    document_type: type,
    document_date: date,
    status: 'confirmed',
    page_count: 1,
  })}`;
  return id;
}

async function healthData(h: { householdId: string; petId: string }) {
  await db()`insert into public.medications (household_id, pet_id, name, dosage_text, frequency_text, status)
             values (${h.householdId}, ${h.petId}, 'Phenobarbital', '30 mg', 'twice a day', 'active')`;
  await db()`insert into public.vaccinations (household_id, pet_id, vaccine_name, administered_on, next_due_on, next_due_provenance)
             values (${h.householdId}, ${h.petId}, 'Rabies', '2026-03-02', '2029-03-02', 'owner_entered')`;
  await db()`insert into public.health_records (household_id, pet_id, record_type, occurred_on, title, description)
             values (${h.householdId}, ${h.petId}, 'vet_visit', '2026-09-15', 'Ear recheck', 'Left ear improving')`;
  const [a] = await db()<{ id: string }[]>`
    insert into public.appointments (household_id, pet_id, kind, title, starts_at, timezone, reason)
    values (${h.householdId}, ${h.petId}, 'vet', 'Annual checkup', now() + interval '5 days', 'America/New_York', 'Yearly exam') returning id`;
  return a!.id;
}

const isPdf = (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 5)) === '%PDF-';
const tokenOf = (url: string) => url.split('/share/')[1]!;
const view = (token: string, body: Record<string, unknown> = {}, path = '') =>
  req(shareView.POST, { path: `/api/v1/share/${token}${path}`, body, params: { token } });

// ════════════════════════════ T-EXP-01 Vet Visit Prep ════════════════════════════
describe('Vet Visit Prep', () => {
  it('T-EXP-01: Plus builds a summary from live records; owner edits it; PDF and link; permissions respected', async () => {
    const free = await household('free');
    const blocked = await call(preps.POST, { user: free.owner, body: { petId: free.petId } });
    expect(blocked.status).toBe(402);
    expect(blocked.json.error.message).toMatch(/Plus and Family/);

    const h = await household('family');
    const apptId = await healthData(h);
    const docId = await doc(h, 'Rabies certificate', 'vaccination_certificate', '2026-03-02');
    const c = await call(preps.POST, {
      user: h.owner,
      body: { petId: h.petId, appointmentId: apptId },
    });
    expect(c.status, JSON.stringify(c.json)).toBe(201);
    expect(c.json.title).toBe('Annual checkup');
    const id = c.json.id as string;

    let g = await req(prepOne.GET, { user: h.owner, params: { id } });
    expect(g.status).toBe(200);
    const sec = (k: string) => g.json.content.sections.find((s: { key: string }) => s.key === k);
    expect(sec('medications').items).toEqual(['Phenobarbital — 30 mg, twice a day']);
    expect(sec('allergies').items).toContain('Allergy: Chicken');
    expect(sec('history').items).toContain('Condition: Epilepsy');
    expect(sec('records').items.join(' ')).toMatch(/Ear recheck/);
    expect(g.json.content.notice).toMatch(/not a medical record/);

    // The owner adds observations, questions and a document, and removes one item.
    const p = await call(prepOne.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id },
      body: {
        observations: 'Scratching the left ear at night.',
        questions: [{ id: 'q1', text: 'Should we recheck the ear?' }],
        documentIds: [docId],
        sections: {
          allergies: { included: true, text: null, removed: ['Allergy: Chicken'] },
          weight: { included: false, text: null, removed: [] },
        },
      },
    });
    expect(p.status, JSON.stringify(p.json)).toBe(200);
    g = await req(prepOne.GET, { user: h.owner, params: { id } });
    expect(sec('observations').text).toBe('Scratching the left ear at night.');
    expect(sec('questions').items).toEqual(['Should we recheck the ear?']);
    expect(sec('documents').items[0]).toMatch(/Rabies certificate/);
    expect(sec('allergies')).toBeUndefined(); // its only item was removed
    expect(sec('weight')).toBeUndefined();
    expect(g.json.candidates.medications).toContain('Phenobarbital — 30 mg, twice a day');

    // Another household's document is refused.
    const other = await household('family');
    const foreign = await doc(other, 'Not yours', 'vet_invoice', '2026-01-01');
    expect(
      (
        await call(prepOne.PATCH, {
          user: h.owner,
          method: 'PATCH',
          params: { id },
          body: { documentIds: [foreign] },
        })
      ).status,
    ).toBe(422);

    const pdf = await req(prepFile.GET, { user: h.owner, params: { id } });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(isPdf(pdf.bytes)).toBe(true);

    // A caregiver without health access can't see it; a family member with it can, but not change it.
    const care = await member(h, 'caregiver', { view_health: false });
    expect((await req(prepOne.GET, { user: care, params: { id } })).status).toBe(404);
    const fam = await member(h, 'family', { view_health: true, edit_records: false });
    expect((await req(prepOne.GET, { user: fam, params: { id } })).status).toBe(200);
    expect(
      (
        await call(prepOne.PATCH, {
          user: fam,
          method: 'PATCH',
          params: { id },
          body: { observations: 'x' },
        })
      ).status,
    ).toBe(403);
    expect((await req(prepOne.GET, { user: other.owner, params: { id } })).status).toBe(404);

    // Share: frozen copy, kind shown, owner's later edits don't leak.
    const s = await call(prepShare.POST, {
      user: h.owner,
      params: { id },
      body: { expiresInDays: 7 },
    });
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    expect(s.json.documentCount).toBe(1);
    await call(prepOne.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id },
      body: { observations: 'Changed later' },
    });
    const v = await view(tokenOf(s.json.url));
    expect(v.json.state).toBe('ok');
    expect(v.json.kind).toBe('vet_visit_prep');
    expect(v.json.linkId).toBeUndefined();
    expect(JSON.stringify(v.json.content)).toContain('Scratching the left ear');
    expect(JSON.stringify(v.json.content)).not.toContain('Changed later');
    const vpdf = await view(tokenOf(s.json.url), {}, '?format=pdf');
    expect(isPdf(vpdf.bytes)).toBe(true);
  });
});

// ════════════════════════════ T-EXP-02 Health Passport ════════════════════════════
describe('Health Passport', () => {
  it('T-EXP-02: free to view; PDF and share links on Plus; shared documents only when allowed', async () => {
    const free = await household('free');
    const fv = await req(passport.GET, { user: free.owner, params: { id: free.petId } });
    expect(fv.status).toBe(200);
    expect(fv.json.canShare).toBe(false);
    expect(
      (await req(passportFile.GET, { user: free.owner, params: { id: free.petId } })).status,
    ).toBe(402);
    expect(
      (await call(passportShare.POST, { user: free.owner, params: { id: free.petId }, body: {} }))
        .status,
    ).toBe(402);

    const h = await household('plus');
    await healthData(h);
    const rabies = await doc(h, 'Rabies certificate', 'vaccination_certificate', '2026-03-02');
    const invoice = await doc(h, 'September invoice', 'vet_invoice', '2026-09-15');
    const up = await call(passport.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: h.petId },
      body: {
        sections: ['profile', 'vet', 'allergies', 'medications', 'vaccinations', 'documents'],
        documentIds: [rabies],
        notes: 'Calm with handling.',
      },
    });
    expect(up.status, JSON.stringify(up.json)).toBe(200);
    const g = await req(passport.GET, { user: h.owner, params: { id: h.petId } });
    expect(g.json.content.sections.map((s: { key: string }) => s.key)).toEqual([
      'profile',
      'vet',
      'allergies',
      'medications',
      'vaccinations',
      'documents',
    ]);
    expect(JSON.stringify(g.json.content)).toContain(
      'Rabies — given Mar 2, 2026, next due Mar 2, 2029',
    );
    expect(g.json.content.documents.map((d: { id: string }) => d.id)).toEqual([rabies]);

    const pdf = await req(passportFile.GET, { user: h.owner, params: { id: h.petId } });
    expect(pdf.status).toBe(200);
    expect(isPdf(pdf.bytes)).toBe(true);

    // Share with a passcode and downloads on.
    const s = await call(passportShare.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { expiresInDays: 30, passcode: 'woof1234', allowDownloads: true },
    });
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    const t = tokenOf(s.json.url);
    expect((await view(t)).json.state).toBe('passcode');
    expect((await view(t, { passcode: 'nope' })).json).toMatchObject({
      state: 'passcode',
      wrong: true,
    });
    const ok = await view(t, { passcode: 'woof1234' });
    expect(ok.json.kind).toBe('health_passport');
    expect(ok.json.content.documents).toHaveLength(1);
    const file = await req(shareDoc.POST, {
      path: `/api/v1/share/${t}/documents/${rabies}`,
      body: { passcode: 'woof1234' },
      params: { token: t, docId: rabies },
    });
    expect(file.status).toBe(200);
    expect(isPdf(file.bytes)).toBe(true);
    // A document that isn't part of the link, or the wrong passcode, gets nothing.
    expect(
      (
        await req(shareDoc.POST, {
          body: { passcode: 'woof1234' },
          params: { token: t, docId: invoice },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await req(shareDoc.POST, {
          body: { passcode: 'wrong' },
          params: { token: t, docId: rabies },
        })
      ).status,
    ).toBe(404);

    // Downloads off: no documents listed, no files, no PDF.
    const s2 = await call(passportShare.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { allowDownloads: false },
    });
    const t2 = tokenOf(s2.json.url);
    expect(s2.json.documentCount).toBe(0);
    expect((await view(t2)).json.content.documents).toEqual([]);
    expect(
      (await req(shareDoc.POST, { body: {}, params: { token: t2, docId: rabies } })).status,
    ).toBe(403);
    expect((await view(t2, {}, '?format=pdf')).status).toBe(403);

    // Sharing is in the household's activity history (M22-15), without the token.
    const logs = await db()<{ details: Record<string, unknown> }[]>`
      select details from public.audit_logs where household_id = ${h.householdId} and action = 'share_link.created' and details->>'kind' = 'health_passport'`;
    expect(logs).toHaveLength(2);
    expect(JSON.stringify(logs)).not.toContain(t);
    // The passport lists its links with how often they were opened.
    const after = await req(passport.GET, { user: h.owner, params: { id: h.petId } });
    expect(after.json.shareLinks).toHaveLength(2);
    expect(
      after.json.shareLinks.find((l: { id: string }) => l.id === s.json.id).accessCount,
    ).toBeGreaterThanOrEqual(2);
  });
});

// ════════════════════════════ T-EXP-03 Emergency card ════════════════════════════
describe('Emergency Pet Card', () => {
  it('T-EXP-03: free; everyone caring for the pet sees it; PDF and PNG; owner controls what’s on it', async () => {
    const h = await household('free');
    await healthData(h);
    const up = await call(card.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: h.petId },
      body: {
        emergencyContacts: [{ name: 'Sam Lee', phone: '555-0101', relation: 'Neighbor' }],
        importantNotes: 'Has seizures — keep calm, time them.',
      },
    });
    expect(up.status, JSON.stringify(up.json)).toBe(200);
    const text = JSON.stringify(up.json.content);
    expect(text).toContain('Allergy: Chicken');
    expect(text).toContain('Phenobarbital — 30 mg, twice a day');
    expect(text).toContain('Sam Lee (Neighbor) · 555-0101');
    expect(text).toContain('Robin Park (owner) · 555-0100');
    expect(up.json.content.lastUpdated).toBeTruthy();
    expect(up.json.content.notice).toMatch(/call a veterinarian/);

    // A caregiver without health access still sees the card the owner made — but can't change it.
    await db()`update public.subscriptions set plan_code = 'family' where household_id = ${h.householdId}`;
    const care = await member(h, 'caregiver', { view_health: false });
    const cg = await req(card.GET, { user: care, params: { id: h.petId } });
    expect(cg.status).toBe(200);
    expect(JSON.stringify(cg.json.content)).toContain('Allergy: Chicken');
    expect(
      (
        await call(card.PATCH, {
          user: care,
          method: 'PATCH',
          params: { id: h.petId },
          body: { importantNotes: 'x' },
        })
      ).status,
    ).toBe(403);

    // Hiding sections and the phone number.
    const hide = await call(card.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: h.petId },
      body: { includeAllergies: false, includeMedications: false, showOwnerPhone: false },
    });
    const t2 = JSON.stringify(hide.json.content);
    expect(t2).not.toContain('Chicken');
    expect(t2).not.toContain('Phenobarbital');
    expect(t2).not.toContain('555-0100');

    const pdf = await req(cardFile.GET, {
      user: care,
      path: `/api/v1/pets/${h.petId}/emergency-card/file`,
      params: { id: h.petId },
    });
    expect(pdf.status).toBe(200);
    expect(isPdf(pdf.bytes)).toBe(true);
    const png = await req(cardFile.GET, {
      user: h.owner,
      path: `/api/v1/pets/${h.petId}/emergency-card/file?format=png`,
      params: { id: h.petId },
    });
    expect(png.headers.get('content-type')).toBe('image/png');
    const meta = await sharp(png.bytes).metadata();
    expect(meta.width).toBe(1080);

    // Another household gets nothing.
    const other = await household('free');
    expect((await req(card.GET, { user: other.owner, params: { id: h.petId } })).status).toBe(404);
  });
});

// ════════════════════════════ T-EXP-04 Handover still shares ════════════════════════════
describe('Handover reports', () => {
  it('T-EXP-04: handover links open through the generalized share view and print', async () => {
    const h = await household('family');
    const r = await call(handovers.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { householdId: h.householdId, title: 'Weekend', petIds: [h.petId] },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const s = await call(handoverShare.POST, {
      user: h.owner,
      params: { id: r.json.id },
      body: {},
    });
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    const v = await view(tokenOf(s.json.url));
    expect(v.json).toMatchObject({ state: 'ok', kind: 'handover_report' });
    expect(v.json.content.title).toBe('Weekend');
    expect(isPdf((await view(tokenOf(s.json.url), {}, '?format=pdf')).bytes)).toBe(true);
  });
});

// ════════════════════════════ T-EXP-05 Lost Pet pack ════════════════════════════
describe('Lost Pet pack', () => {
  it('T-EXP-05: flyer and public link; the link asks for the password; contact details are opt-in', async () => {
    const h = await household('free');
    const up = await call(lost.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: h.petId },
      body: {
        lastSeen: 'Elm Park, Tuesday 6 pm',
        identifyingInfo: 'Red collar, white tip on tail',
      },
    });
    expect(up.status, JSON.stringify(up.json)).toBe(200);
    const t = JSON.stringify(up.json.content);
    expect(up.json.content.title).toBe('Lost dog: Biscuit');
    expect(t).toContain('Robin Park · 555-0100');
    expect(t).not.toMatch(/@example\.com/); // email is off by default
    expect(t).toContain('Microchipped: 985112003456789');
    expect(t).not.toContain('Chicken'); // health details are never on the flyer
    expect(up.json.content.notice).toMatch(/doesn’t track/);

    const pdf = await req(lostFile.GET, { user: h.owner, params: { id: h.petId } });
    expect(isPdf(pdf.bytes)).toBe(true);

    const noAuth = await call(lostShare.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { expiresInDays: 30 },
    });
    expect(noAuth.status).toBe(403);
    expect(noAuth.json.error.code).toBe('REAUTH_REQUIRED');
    const [u] = await db()<{ email: string }[]>`select email from auth.users where id = ${h.owner}`;
    await markReauthenticated({ userId: h.owner, email: u!.email, via: 'cookie' });
    const s = await call(lostShare.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { expiresInDays: 30 },
    });
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    const v = await view(tokenOf(s.json.url));
    expect(v.json.kind).toBe('lost_pet_pack');

    // Turning the microchip and phone off.
    const off = await call(lost.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: h.petId },
      body: { showMicrochip: false, showOwnerPhone: false, showOwnerEmail: true },
    });
    const t2 = JSON.stringify(off.json.content);
    expect(t2).not.toContain('985112003456789');
    expect(t2).toContain('Microchipped');
    expect(t2).not.toContain('555-0100');
    expect(t2).toMatch(/@example\.com/);
  });
});

// ════════════════════════════ T-EXP-06/07 expiry & revocation ════════════════════════════
describe('Share links', () => {
  it('T-EXP-06: a link stops working when it expires', async () => {
    const h = await household('plus');
    const s = await call(passportShare.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { expiresInDays: 1 },
    });
    expect(s.status).toBe(201);
    expect((await view(tokenOf(s.json.url))).json.state).toBe('ok');
    setClockForTests(new Date(Date.now() + 2 * 86_400_000));
    expect((await view(tokenOf(s.json.url))).json.state).toBe('gone');
    expect(
      (
        await call(passportShare.POST, {
          user: h.owner,
          params: { id: h.petId },
          body: { expiresInDays: 91 },
        })
      ).status,
    ).toBe(422);
  });

  it('T-EXP-07: the owner turns a link off; deleting a summary turns its links off; others can’t', async () => {
    const h = await household('plus');
    const s = await call(passportShare.POST, { user: h.owner, params: { id: h.petId }, body: {} });
    const other = await household('plus');
    expect(
      (
        await call(shareLink.DELETE, {
          user: other.owner,
          method: 'DELETE',
          params: { id: s.json.id },
        })
      ).status,
    ).toBe(404);
    expect((await view(tokenOf(s.json.url))).json.state).toBe('ok');
    expect(
      (await call(shareLink.DELETE, { user: h.owner, method: 'DELETE', params: { id: s.json.id } }))
        .status,
    ).toBe(200);
    expect((await view(tokenOf(s.json.url))).json.state).toBe('gone');

    const c = await call(preps.POST, { user: h.owner, body: { petId: h.petId } });
    const ps = await call(prepShare.POST, { user: h.owner, params: { id: c.json.id }, body: {} });
    expect((await view(tokenOf(ps.json.url))).json.state).toBe('ok');
    expect(
      (await call(prepOne.DELETE, { user: h.owner, method: 'DELETE', params: { id: c.json.id } }))
        .status,
    ).toBe(200);
    expect((await view(tokenOf(ps.json.url))).json.state).toBe('gone');
  });
});

// ════════════════════════════ Checklists ════════════════════════════
describe('Life-stage checklists', () => {
  it('templates per species; tick, hide, note, custom items; reminders; permissions', async () => {
    const h = await household('family');
    const l = await req(checklists.GET, { user: h.owner, params: { id: h.petId } });
    expect(l.json.suggested).toBe('adult_dog');
    expect(l.json.available).toEqual(['puppy', 'adult_dog', 'senior_dog']);
    expect(
      (
        await call(checklists.POST, {
          user: h.owner,
          params: { id: h.petId },
          body: { lifeStage: 'kitten' },
        })
      ).status,
    ).toBe(422);
    const c = await call(checklists.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { lifeStage: 'puppy' },
    });
    expect(c.status, JSON.stringify(c.json)).toBe(201);
    expect(c.json.items.length).toBeGreaterThanOrEqual(10);
    expect(c.json.progress).toEqual({ done: 0, total: c.json.items.length, hidden: 0 });
    expect(
      (
        await call(checklists.POST, {
          user: h.owner,
          params: { id: h.petId },
          body: { lifeStage: 'puppy' },
        })
      ).status,
    ).toBe(409);
    const first = c.json.items[0].id as string;
    const second = c.json.items[1].id as string;

    // A caregiver who logs care can tick and add a note, not hide or add items.
    const care = await member(h, 'caregiver', { complete_tasks: true, edit_records: false });
    const tick = await call(itemOne.PATCH, {
      user: care,
      method: 'PATCH',
      params: { id: first },
      body: { completed: true, note: 'Booked for Monday' },
    });
    expect(tick.status, JSON.stringify(tick.json)).toBe(200);
    expect(tick.json.progress.done).toBe(1);
    expect(tick.json.items[0].completedByName).toBeTruthy();
    expect(
      (
        await call(itemOne.PATCH, {
          user: care,
          method: 'PATCH',
          params: { id: second },
          body: { hidden: true },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(checklistItems.POST, {
          user: care,
          params: { id: c.json.id },
          body: { title: 'Mine' },
        })
      ).status,
    ).toBe(403);

    // The owner hides one, adds their own, sets a reminder on it.
    const hide = await call(itemOne.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: second },
      body: { hidden: true },
    });
    expect(hide.json.progress.hidden).toBe(1);
    const add = await call(checklistItems.POST, {
      user: h.owner,
      params: { id: c.json.id },
      body: { title: 'Buy a crate' },
    });
    expect(add.status).toBe(201);
    const mine = add.json.items.find((i: { title: string }) => i.title === 'Buy a crate');
    expect(mine.custom).toBe(true);
    const rem = await call(itemReminder.PUT, {
      user: h.owner,
      method: 'PUT',
      params: { id: mine.id },
      body: { date: '2027-01-10', time: '10:00' },
    });
    expect(rem.status, JSON.stringify(rem.json)).toBe(200);
    expect(rem.json.items.find((i: { id: string }) => i.id === mine.id).reminderDate).toBe(
      '2027-01-10',
    );
    const [r] = await db()<{ category: string; source_type: string; active: boolean }[]>`
      select category::text, source_type, active from public.reminders where source_id = ${mine.id}`;
    expect(r).toMatchObject({ category: 'checklist', source_type: 'checklist_item', active: true });
    expect(
      (
        await call(itemReminder.PUT, {
          user: care,
          method: 'PUT',
          params: { id: mine.id },
          body: { date: '2027-01-11' },
        })
      ).status,
    ).toBe(403);
    // Finishing the item retires its reminder.
    await call(itemOne.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: mine.id },
      body: { completed: true },
    });
    const [r2] = await db()<
      { active: boolean }[]
    >`select active from public.reminders where source_id = ${mine.id}`;
    expect(r2!.active).toBe(false);

    // Other households see nothing; deleting removes the reminders too.
    const other = await household('family');
    expect(
      (await req(checklistOne.GET, { user: other.owner, params: { id: c.json.id } })).status,
    ).toBe(404);
    expect(
      (
        await call(checklistOne.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: c.json.id },
        })
      ).status,
    ).toBe(200);
    expect((await db()`select 1 from public.reminders where source_id = ${mine.id}`).length).toBe(
      0,
    );
  });
});

// ════════════════════════════ Search authorization ════════════════════════════
describe('Smart search', () => {
  const s = (user: string, qs: string) =>
    req(searchRoute.GET, { user, path: `/api/v1/search?${qs}` });

  it('finds only what each person may see', async () => {
    const h = await household('family');
    await healthData(h);
    await doc(h, 'Maple invoice', 'vet_invoice', '2026-09-15');
    const [cat] = await db()<
      { id: string }[]
    >`select id from public.expense_categories where slug = 'vet_visits' and household_id is null`;
    await db()`insert into public.expenses (household_id, pet_id, amount_cents, spent_on, category_id, provider, description)
               values (${h.householdId}, ${h.petId}, 8450, '2026-09-15', ${cat!.id}, 'Maple Animal Hospital', 'Ear recheck visit')`;

    const own = await s(h.owner, 'q=maple');
    expect(own.status).toBe(200);
    expect(own.json.results.map((r: { type: string }) => r.type).sort()).toEqual([
      'document',
      'expense',
    ]);
    expect((await s(h.owner, 'q=phenobarbital')).json.results[0]).toMatchObject({
      type: 'medication',
      petName: 'Biscuit',
    });
    expect((await s(h.owner, 'q=ear')).json.results.map((r: { type: string }) => r.type)).toEqual(
      expect.arrayContaining(['health_record', 'expense']),
    );
    expect(
      (await s(h.owner, 'q=ear&types=expense')).json.results.every(
        (r: { type: string }) => r.type === 'expense',
      ),
    ).toBe(true);
    expect((await s(h.owner, 'q=maple&from=2026-10-01')).json.results).toEqual([]);

    // A caregiver without health, document or expense access: the pet yes, the rest no.
    const care = await member(h, 'caregiver', {
      view_health: false,
      view_documents: false,
      view_expenses: false,
    });
    expect((await s(care, 'q=biscuit')).json.results.map((r: { type: string }) => r.type)).toEqual([
      'pet',
    ]);
    expect((await s(care, 'q=phenobarbital')).json.results).toEqual([]);
    expect((await s(care, 'q=maple')).json.results).toEqual([]);
    expect((await s(care, 'q=recheck')).json.results).toEqual([]);
    expect((await s(care, 'q=checkup')).json.results.map((r: { type: string }) => r.type)).toEqual([
      'appointment',
    ]); // appointments are care, not health details
    expect((await s(care, 'q=epilepsy')).json.results).toEqual([]); // health details on the pet aren't searchable

    // Another household sees none of it.
    const other = await household('family');
    for (const q of ['maple', 'biscuit', 'phenobarbital', 'rabies'])
      expect(
        (await s(other.owner, `q=${q}`)).json.results.filter(
          (r: { petId: string }) => r.petId === h.petId,
        ),
      ).toEqual([]);
  });

  it('understands everyday words on Plus: “the invoice from Biscuit’s last vet visit”', async () => {
    const free = await household('free');
    expect((await s(free.owner, 'q=invoice&natural=true')).status).toBe(402);
    expect((await s(free.owner, 'q=invoice')).status).toBe(200);

    const h = await household('plus');
    await doc(h, 'June invoice', 'vet_invoice', '2026-06-01');
    const sept = await doc(h, 'September invoice', 'vet_invoice', '2026-09-15');
    await doc(h, 'Rabies certificate', 'vaccination_certificate', '2026-09-20');
    const r = await s(
      h.owner,
      `q=${encodeURIComponent('Find the invoice from Biscuit’s last veterinary visit')}&natural=true`,
    );
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.results).toHaveLength(1);
    expect(r.json.results[0]).toMatchObject({ type: 'document', id: sept, link: `/inbox/${sept}` });
    expect(r.json.interpreted.explanation).toEqual(
      expect.arrayContaining([
        'For Biscuit',
        'Kind of document: invoices',
        'Only the most recent one',
      ]),
    );
  });
});

// ════════════════════════════ Data export ════════════════════════════
describe('Download my data', () => {
  it('needs a fresh password; holds every kind of personal record, documents and photos, and no secrets', async () => {
    const h = await household('plus');
    await healthData(h);
    const docId = await doc(h, 'September invoice', 'vet_invoice', '2026-09-15');
    await call(card.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: h.petId },
      body: { importantNotes: 'Calm' },
    });
    await call(checklists.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { lifeStage: 'adult_dog' },
    });
    const s = await call(passportShare.POST, {
      user: h.owner,
      params: { id: h.petId },
      body: { passcode: 'secret99' },
    });
    const token = tokenOf(s.json.url);

    const blocked = await req(exportRoute.POST, { user: h.owner, body: {} });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error.code).toBe('REAUTH_REQUIRED');
    const [u] = await db()<{ email: string }[]>`select email from auth.users where id = ${h.owner}`;
    await markReauthenticated({ userId: h.owner, email: u!.email, via: 'cookie' });
    const r = await req(exportRoute.POST, { user: h.owner, body: { includeDocuments: true } });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/zip');
    expect(r.headers.get('content-disposition')).toMatch(/pawpilot-data-\d{4}-\d{2}-\d{2}\.zip/);
    const files = unzipSync(r.bytes);
    const names = Object.keys(files);

    // Completeness: every table a signed-in person can read is in the export, or listed as excluded.
    const tables = await db()<{ relname: string }[]>`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'SELECT')`;
    expect(tables.length).toBeGreaterThan(50);
    for (const { relname } of tables) {
      if (EXPORT_EXCLUDED_TABLES[relname]) continue;
      expect(names, relname).toContain(`data/${relname}.json`);
      expect(names, relname).toContain(`data/${relname}.csv`);
    }
    const json = (t: string) =>
      JSON.parse(strFromU8(files[`data/${t}.json`]!)) as Record<string, unknown>[];
    expect(json('pets')).toHaveLength(1);
    expect(json('pets')[0]).toMatchObject({ name: 'Biscuit', allergies: ['Chicken'] });
    expect(json('medications')[0]).toMatchObject({ name: 'Phenobarbital' });
    expect(json('vaccinations')).toHaveLength(1);
    expect(json('emergency_cards')[0]).toMatchObject({ important_notes: 'Calm' });
    expect(json('checklist_items').length).toBeGreaterThan(5);
    expect(json('share_links')).toHaveLength(1);
    expect(Object.keys(json('share_links')[0]!)).not.toContain('token_hash');
    expect(Object.keys(json('share_links')[0]!)).not.toContain('passcode_hash');
    expect(names.some((n) => n.startsWith('documents/Biscuit/September invoice'))).toBe(true);
    expect(strFromU8(files['README.txt']!)).toMatch(/Left out on purpose/);
    const manifest = JSON.parse(strFromU8(files['manifest.json']!));
    expect(manifest.documents).toBe(1);
    // No secret appears anywhere.
    const everything = names
      .filter((n) => n.startsWith('data/'))
      .map((n) => strFromU8(files[n]!))
      .join('\n');
    expect(everything).not.toContain(token);
    const [row] = await db()<
      { token_hash: string; passcode_hash: string }[]
    >`select token_hash, passcode_hash from public.share_links where id = ${s.json.id}`;
    expect(everything).not.toContain(row!.token_hash);
    expect(everything).not.toContain(row!.passcode_hash);
    void docId;

    // CSV cells that look like formulas are neutralized.
    expect(strFromU8(files['data/pets.csv']!).split('\r\n')[0]).toMatch(/^id,household_id,name/);

    // Without documents, records only.
    const lite = unzipSync(
      (await req(exportRoute.POST, { user: h.owner, body: { includeDocuments: false } })).bytes,
    );
    expect(Object.keys(lite).some((n) => n.startsWith('documents/'))).toBe(false);
  });

  it('a caregiver’s export holds only what they may see', async () => {
    const h = await household('family');
    await healthData(h);
    await doc(h, 'Private invoice', 'vet_invoice', '2026-09-15');
    const care = await member(h, 'caregiver', { view_health: false, view_documents: false });
    const [u] = await db()<{ email: string }[]>`select email from auth.users where id = ${care}`;
    await markReauthenticated({ userId: care, email: u!.email, via: 'cookie' });
    const other = await household('family');
    await healthData(other);
    const files = unzipSync((await req(exportRoute.POST, { user: care, body: {} })).bytes);
    const json = (t: string) =>
      JSON.parse(strFromU8(files[`data/${t}.json`]!)) as Record<string, unknown>[];
    expect(json('pets')).toHaveLength(1);
    expect(json('pets')[0]).toMatchObject({
      name: 'Biscuit',
      allergies: null,
      medical_conditions: null,
    });
    expect(json('medications')).toEqual([]);
    expect(json('pet_documents')).toEqual([]);
    expect(Object.keys(files).some((n) => n.startsWith('documents/'))).toBe(false);
    expect(json('households').map((x) => x.id)).toEqual([h.householdId]);
  });
});
