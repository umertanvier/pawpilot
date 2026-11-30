/**
 * Phase 2 API integration tests: pets, photos, weights, contacts, dashboard — against a real
 * local Postgres with RLS, and an in-memory file store standing in for Supabase Storage.
 */
import sharp from 'sharp';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as households from '@/app/api/v1/households/route';
import * as pets from '@/app/api/v1/pets/route';
import * as pet from '@/app/api/v1/pets/[id]/route';
import * as archive from '@/app/api/v1/pets/[id]/archive/route';
import * as unarchive from '@/app/api/v1/pets/[id]/unarchive/route';
import * as photo from '@/app/api/v1/pets/[id]/photo/route';
import * as weights from '@/app/api/v1/pets/[id]/weights/route';
import * as weight from '@/app/api/v1/weights/[id]/route';
import * as contacts from '@/app/api/v1/contacts/route';
import * as contact from '@/app/api/v1/contacts/[id]/route';
import * as dashboard from '@/app/api/v1/dashboard/route';
import * as mePhoto from '@/app/api/v1/me/photo/route';
import { memoryFileStore, setFileStoreForTests } from '@/server/storage';
import { call, createUser, db, installFakeAuth, uniqueEmail } from './helpers';

const store = memoryFileStore();
beforeAll(() => {
  db();
  setFileStoreForTests(store);
});
beforeEach(() => installFakeAuth());

async function owner(plan: 'free' | 'family' = 'free') {
  const id = await createUser(uniqueEmail('owner'));
  const r = await call(households.POST, {
    user: id,
    body: { name: 'Home', timezone: 'America/Chicago' },
  });
  const householdId = r.json.id as string;
  if (plan !== 'free') {
    await db()`update public.subscriptions set plan_code = ${plan}, current_period_end = now() + interval '30 days' where household_id = ${householdId}`;
  }
  return { id, householdId };
}

async function addPet(user: string, body: Record<string, unknown> = {}) {
  const r = await call(pets.POST, { user, body: { name: 'Biscuit', species: 'dog', ...body } });
  return r;
}

async function rawUpload(
  user: string,
  petId: string,
  bytes: Uint8Array,
  contentType = 'image/png',
) {
  const req = new Request(`http://localhost:3000/api/v1/pets/${petId}/photo`, {
    method: 'PUT',
    headers: {
      'x-test-user': user,
      origin: 'http://localhost:3000',
      'content-type': contentType,
      'content-length': String(bytes.byteLength),
    },
    body: bytes as unknown as BodyInit,
  });
  const res = await photo.PUT(req, { params: Promise.resolve({ id: petId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe('pets', () => {
  it('creates a pet with an initial weight; owner gets full permissions', async () => {
    const o = await owner();
    const r = await addPet(o.id, {
      breed: 'Golden Retriever',
      allergies: ['Chicken'],
      initialWeight: { weight: 61.5, unit: 'lb' },
      dateOfBirth: '2022-04-01',
    });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({
      name: 'Biscuit',
      breed: 'Golden Retriever',
      allergies: ['Chicken'],
      dateOfBirth: '2022-04-01',
      ageIsEstimated: false,
    });
    expect(r.json.latestWeight).toMatchObject({
      weight: 61.5,
      unit: 'lb',
      provenance: 'owner_entered',
    });
    expect(r.json.permissions).toEqual({
      viewHealth: true,
      editRecords: true,
      viewInsurance: true,
      viewExpenses: true,
      manageExpenses: true,
      viewDocuments: true,
      manageDocuments: true,
      completeTasks: true,
      delete: true,
    });
    const [p] = await db()`select onboarding_state from public.profiles where id = ${o.id}`;
    expect(p!.onboarding_state.add_pet).toBe('done');
  });

  it('stores an estimated age as an approximate birth month', async () => {
    const o = await owner();
    const r = await addPet(o.id, { estimatedAge: { years: 3, months: 0 } });
    expect(r.json.ageIsEstimated).toBe(true);
    expect(r.json.dateOfBirth).toBeNull();
    expect(r.json.estimatedBirthMonth).toMatch(/^\d{4}-\d{2}-01$/);
  });

  it('enforces the Free plan limit with an upgrade message', async () => {
    const o = await owner();
    await addPet(o.id);
    const r = await addPet(o.id, { name: 'Luna', species: 'cat' });
    expect(r.status).toBe(402);
    expect(r.json.error.code).toBe('PLAN_REQUIRED');
  });

  it('partial updates never wipe other fields; null clears a field', async () => {
    const o = await owner();
    const { json: p } = await addPet(o.id, { breed: 'Beagle', color: 'Tricolor' });
    const r = await call(pet.PATCH, {
      method: 'PATCH',
      user: o.id,
      params: { id: p.id },
      body: { color: 'Brown and white' },
    });
    expect(r.json).toMatchObject({ breed: 'Beagle', color: 'Brown and white' });
    const r2 = await call(pet.PATCH, {
      method: 'PATCH',
      user: o.id,
      params: { id: p.id },
      body: { breed: null },
    });
    expect(r2.json.breed).toBeNull();
    expect(r2.json.color).toBe('Brown and white');
  });

  it('validates dates against what is already stored', async () => {
    const o = await owner();
    const { json: p } = await addPet(o.id, { dateOfBirth: '2023-05-01' });
    const r = await call(pet.PATCH, {
      method: 'PATCH',
      user: o.id,
      params: { id: p.id },
      body: { adoptionDate: '2022-01-01' },
    });
    expect(r.status).toBe(422);
    expect(r.json.error.fields.adoptionDate).toMatch(/before the birth date/);
  });

  it('hides pets from other households (404, not 403)', async () => {
    const a = await owner();
    const b = await owner();
    const { json: p } = await addPet(a.id);
    expect((await call(pet.GET, { user: b.id, params: { id: p.id } })).status).toBe(404);
    expect(
      (
        await call(pet.PATCH, {
          method: 'PATCH',
          user: b.id,
          params: { id: p.id },
          body: { name: 'X' },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(pet.DELETE, {
          method: 'DELETE',
          user: b.id,
          params: { id: p.id },
          body: { confirmName: 'Biscuit' },
        })
      ).status,
    ).toBe(404);
    const list = await call(pets.GET, { user: b.id });
    expect(list.json.data).toEqual([]);
  });

  it('archives and restores, and restoring respects the plan limit', async () => {
    const o = await owner();
    const { json: first } = await addPet(o.id);
    const a = await call(archive.POST, { user: o.id, params: { id: first.id }, body: {} });
    expect(a.json.archivedAt).not.toBeNull();
    expect((await call(pets.GET, { user: o.id })).json.data).toHaveLength(0);
    expect((await call(pets.GET.bind(null), { user: o.id })).status).toBe(200);
    const second = await addPet(o.id, { name: 'Luna', species: 'cat' });
    expect(second.status).toBe(201);
    const restore = await call(unarchive.POST, { user: o.id, params: { id: first.id }, body: {} });
    expect(restore.status).toBe(402);
  });

  it('deletes only when the name is typed, and removes the photo files', async () => {
    const o = await owner();
    const { json: p } = await addPet(o.id);
    const png = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#c08040' },
    })
      .png()
      .toBuffer();
    await rawUpload(o.id, p.id, new Uint8Array(png));
    expect([...store.files.keys()].some((k) => k.includes(p.id))).toBe(true);
    const wrong = await call(pet.DELETE, {
      method: 'DELETE',
      user: o.id,
      params: { id: p.id },
      body: { confirmName: 'Rex' },
    });
    expect(wrong.status).toBe(422);
    const ok = await call(pet.DELETE, {
      method: 'DELETE',
      user: o.id,
      params: { id: p.id },
      body: { confirmName: 'biscuit' },
    });
    expect(ok.status).toBe(200);
    expect([...store.files.keys()].some((k) => k.includes(p.id))).toBe(false);
    const [audit] =
      await db()`select details from public.audit_logs where action = 'pet.deleted' and household_id = ${o.householdId}`;
    expect(audit!.details.pet_name).toBe('Biscuit');
  });
});

describe('pet photos', () => {
  it('re-encodes uploads to JPEG, strips location metadata, and makes a thumbnail', async () => {
    const o = await owner();
    const { json: p } = await addPet(o.id);
    const withGps = await sharp({
      create: { width: 2400, height: 1800, channels: 3, background: '#7aa0c0' },
    })
      .jpeg()
      .withExif({
        IFD0: { Make: 'TestPhone' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 52/1 0/1' },
      })
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();
    const r = await rawUpload(o.id, p.id, new Uint8Array(withGps), 'image/jpeg');
    expect(r.status).toBe(200);
    expect(r.json.hasPhoto).toBe(true);

    const large = await call(photo.GET, { user: o.id, params: { id: p.id } });
    expect(large.status).toBe(200);
    const res = await photo.GET(
      new Request(`http://localhost:3000/x?size=large`, { headers: { 'x-test-user': o.id } }),
      { params: Promise.resolve({ id: p.id }) },
    );
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    const bytes = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.exif).toBeUndefined();
    expect(Math.max(meta.width!, meta.height!)).toBe(1024);
    const thumb = await photo.GET(
      new Request('http://localhost:3000/x', { headers: { 'x-test-user': o.id } }),
      { params: Promise.resolve({ id: p.id }) },
    );
    const tmeta = await sharp(Buffer.from(await thumb.arrayBuffer())).metadata();
    expect([tmeta.width, tmeta.height]).toEqual([256, 256]);
  });

  it('rejects files that are not really images', async () => {
    const o = await owner();
    const { json: p } = await addPet(o.id);
    const fake = new TextEncoder().encode('%PDF-1.7 pretending to be a photo');
    expect((await rawUpload(o.id, p.id, fake, 'image/png')).status).toBe(415);
    expect((await rawUpload(o.id, p.id, new Uint8Array(0))).status).toBe(422);
  });

  it('never serves a photo to another household', async () => {
    const a = await owner();
    const b = await owner();
    const { json: p } = await addPet(a.id);
    const png = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#000' } })
      .png()
      .toBuffer();
    await rawUpload(a.id, p.id, new Uint8Array(png));
    const res = await photo.GET(
      new Request('http://localhost:3000/x', { headers: { 'x-test-user': b.id } }),
      { params: Promise.resolve({ id: p.id }) },
    );
    expect(res.status).toBe(404);
    expect((await rawUpload(b.id, p.id, new Uint8Array(png))).status).toBe(404);
  });
});

describe('profile photo', () => {
  it('uploads, serves only to you, replaces and removes the old files', async () => {
    const o = await owner();
    const other = await owner();
    const png = await sharp({
      create: { width: 600, height: 400, channels: 3, background: '#a06' },
    })
      .png()
      .toBuffer();
    const put = (user: string) =>
      mePhoto.PUT(
        new Request('http://localhost:3000/api/v1/me/photo', {
          method: 'PUT',
          headers: {
            'x-test-user': user,
            origin: 'http://localhost:3000',
            'content-type': 'image/png',
            'content-length': String(png.byteLength),
          },
          body: new Uint8Array(png) as unknown as BodyInit,
        }),
        { params: Promise.resolve({}) },
      );
    const first = await put(o.id);
    expect(first.status).toBe(200);
    const me1 = await first.json();
    expect(me1.avatarUrl).toMatch(/^\/api\/v1\/me\/photo\?v=/);
    const get = await call(mePhoto.GET, { user: o.id });
    expect(get.status).toBe(200);
    // Another user asking the same route only ever gets their own (none) — never o's photo.
    expect((await call(mePhoto.GET, { user: other.id })).status).toBe(404);

    const before = [...store.files.keys()].filter((k) => k.startsWith(`avatars/user/${o.id}/`));
    expect(before).toHaveLength(2);
    const second = await put(o.id);
    expect((await second.json()).avatarUrl).not.toBe(me1.avatarUrl);
    const after = [...store.files.keys()].filter((k) => k.startsWith(`avatars/user/${o.id}/`));
    expect(after).toHaveLength(2);
    expect(after).not.toEqual(before);

    const del = await call(mePhoto.DELETE, { user: o.id });
    expect(del.status).toBe(200);
    expect(del.json.avatarUrl).toBeNull();
    expect(
      [...store.files.keys()].filter((k) => k.startsWith(`avatars/user/${o.id}/`)),
    ).toHaveLength(0);
  });
});

describe('weights', () => {
  it('adds, lists newest first, edits and deletes', async () => {
    const o = await owner();
    const { json: p } = await addPet(o.id);
    const a = await call(weights.POST, {
      user: o.id,
      params: { id: p.id },
      body: { measuredOn: '2026-01-10', weight: 60, unit: 'lb' },
    });
    const b = await call(weights.POST, {
      user: o.id,
      params: { id: p.id },
      body: { measuredOn: '2026-06-01', weight: 27.5, unit: 'kg', notes: 'After diet change' },
    });
    expect(a.status).toBe(201);
    const list = await call(weights.GET, { user: o.id, params: { id: p.id } });
    expect(list.json.data.map((w: { measuredOn: string }) => w.measuredOn)).toEqual([
      '2026-06-01',
      '2026-01-10',
    ]);
    const fresh = await call(pet.GET, { user: o.id, params: { id: p.id } });
    expect(fresh.json.latestWeight.id).toBe(b.json.id);
    const e = await call(weight.PATCH, {
      method: 'PATCH',
      user: o.id,
      params: { id: a.json.id },
      body: { measuredOn: '2026-01-11', weight: 59.4, unit: 'lb' },
    });
    expect(e.json).toMatchObject({ measuredOn: '2026-01-11', weight: 59.4 });
    expect(
      (await call(weight.DELETE, { method: 'DELETE', user: o.id, params: { id: a.json.id } }))
        .status,
    ).toBe(200);
    const future = await call(weights.POST, {
      user: o.id,
      params: { id: p.id },
      body: { measuredOn: '2999-01-01', weight: 60, unit: 'lb' },
    });
    expect(future.status).toBe(422);
  });

  it('other households cannot read or add weights', async () => {
    const a = await owner();
    const b = await owner();
    const { json: p } = await addPet(a.id);
    expect((await call(weights.GET, { user: b.id, params: { id: p.id } })).status).toBe(404);
    expect(
      (
        await call(weights.POST, {
          user: b.id,
          params: { id: p.id },
          body: { measuredOn: '2026-01-10', weight: 1, unit: 'lb' },
        })
      ).status,
    ).toBe(404);
  });
});

describe('contacts and vets', () => {
  it('creates a vet, links it to a pet, edits and deletes it', async () => {
    const o = await owner();
    const c = await call(contacts.POST, {
      user: o.id,
      body: {
        kind: 'vet_clinic',
        name: 'Maple Street Animal Clinic',
        phone: '(312) 555-0100',
        email: '',
      },
    });
    expect(c.status).toBe(201);
    expect(c.json.email).toBeNull();
    const { json: p } = await addPet(o.id, { primaryVetId: c.json.id });
    expect(p.primaryVet).toMatchObject({
      name: 'Maple Street Animal Clinic',
      phone: '(312) 555-0100',
    });
    const upd = await call(contact.PUT, {
      method: 'PUT',
      user: o.id,
      params: { id: c.json.id },
      body: { kind: 'vet_clinic', name: 'Maple St. Clinic', afterHoursPhone: '312-555-0199' },
    });
    expect(upd.json).toMatchObject({
      name: 'Maple St. Clinic',
      phone: null,
      afterHoursPhone: '312-555-0199',
    });
    expect(
      (await call(contact.DELETE, { method: 'DELETE', user: o.id, params: { id: c.json.id } }))
        .status,
    ).toBe(200);
    expect((await call(pet.GET, { user: o.id, params: { id: p.id } })).json.primaryVet).toBeNull();
  });

  it('refuses to link a vet from another household', async () => {
    const a = await owner();
    const b = await owner();
    const bVet = await call(contacts.POST, {
      user: b.id,
      body: { kind: 'vet_clinic', name: 'B Vet' },
    });
    const r = await addPet(a.id, { primaryVetId: bVet.json.id });
    expect(r.status).toBe(422);
    expect((await call(contacts.GET, { user: a.id })).json.data).toEqual([]);
    expect(
      (
        await call(contact.PUT, {
          method: 'PUT',
          user: a.id,
          params: { id: bVet.json.id },
          body: { kind: 'other', name: 'Hijack' },
        })
      ).status,
    ).toBe(404);
  });
});

describe('permissions for non-owners', () => {
  it('a view-only member sees the pet but not health details, and cannot edit, archive or delete', async () => {
    const o = await owner('family');
    const { json: p } = await addPet(o.id, {
      allergies: ['Chicken'],
      insuranceProvider: 'Acme Pet Insurance',
    });
    const helper = await createUser(uniqueEmail('helper'));
    const [m] = await db()<
      { id: string }[]
    >`insert into public.household_members (household_id, user_id, role) values (${o.householdId}, ${helper}, 'caregiver') returning id`;
    await db()`insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health) values (${o.householdId}, ${p.id}, ${m!.id}, true, false)`;

    const r = await call(pet.GET, { user: helper, params: { id: p.id } });
    expect(r.status).toBe(200);
    expect(r.json.allergies).toBeUndefined();
    expect(r.json.insuranceProvider).toBeUndefined();
    expect(r.json.permissions).toEqual({
      viewHealth: false,
      editRecords: false,
      viewInsurance: false,
      viewExpenses: false,
      manageExpenses: false,
      viewDocuments: false,
      manageDocuments: false,
      completeTasks: true, // caregivers may log care by default (can_complete_tasks defaults to true)
      delete: false,
    });
    expect(
      (
        await call(pet.PATCH, {
          method: 'PATCH',
          user: helper,
          params: { id: p.id },
          body: { name: 'X' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(archive.POST, { user: helper, params: { id: p.id }, body: {} })).status,
    ).toBe(403);
    expect(
      (
        await call(pet.DELETE, {
          method: 'DELETE',
          user: helper,
          params: { id: p.id },
          body: { confirmName: 'Biscuit' },
        })
      ).status,
    ).toBe(403);
    expect((await call(weights.GET, { user: helper, params: { id: p.id } })).status).toBe(403);
    expect(
      (await call(pets.POST, { user: helper, body: { name: 'New', species: 'cat' } })).status,
    ).toBe(403);
  });
});

describe('dashboard', () => {
  it('reports pets and whether another pet can be added', async () => {
    const o = await owner();
    let d = await call(dashboard.GET, { user: o.id });
    expect(d.json).toMatchObject({ pets: [], canAddPet: true, petLimit: 1 });
    await addPet(o.id);
    d = await call(dashboard.GET, { user: o.id });
    expect(d.json.pets).toHaveLength(1);
    expect(d.json.canAddPet).toBe(false);
  });
});
