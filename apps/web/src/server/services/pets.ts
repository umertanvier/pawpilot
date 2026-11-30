import 'server-only';
import {
  AppError,
  estimatedBirthMonth,
  todayIn,
  type ContactDto,
  type PetCreate,
  type PetDto,
  type WeightDto,
  type petUpdateSchema,
  type weightInputSchema,
} from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { withUser, type Tx } from '../db';
import { processPetPhoto } from '../images';
import { fileStore } from '../storage';
import { contactFromRow, type ContactRow } from './contacts';

type PetUpdate = z.output<typeof petUpdateSchema>;
type WeightInput = z.output<typeof weightInputSchema>;

interface PetRow {
  id: string;
  household_id: string;
  name: string;
  species: PetDto['species'];
  breed: string | null;
  date_of_birth: string | null;
  estimated_birth_month: string | null;
  age_is_estimated: boolean;
  sex: PetDto['sex'];
  neuter_status: PetDto['neuterStatus'];
  color: string | null;
  identifying_features: string | null;
  microchip_number: string | null;
  adoption_date: string | null;
  photo_path: string | null;
  allergies: string[];
  sensitivities: string[];
  medical_conditions: string[];
  special_care_notes: string | null;
  insurance_provider: string | null;
  insurance_policy_summary: string | null;
  custom_notes: string | null;
  archived_at: Date | null;
  updated_at: Date;
  can_health: boolean;
  can_edit: boolean;
  can_insurance: boolean;
  can_view_expenses: boolean;
  can_manage_expenses: boolean;
  can_view_docs: boolean;
  can_manage_docs: boolean;
  can_complete: boolean;
  is_owner: boolean;
  primary_vet: ContactRow | null;
  emergency_vet: ContactRow | null;
  latest_weight: WeightRow | null;
}

export interface WeightRow {
  id: string;
  measured_on: string;
  weight: string | number;
  unit: 'lb' | 'kg';
  notes: string | null;
  provenance: WeightDto['provenance'];
}

export const weightFromRow = (w: WeightRow): WeightDto => ({
  id: w.id,
  measuredOn: String(w.measured_on).slice(0, 10),
  weight: Number(w.weight),
  unit: w.unit,
  notes: w.notes,
  provenance: w.provenance,
});

const d = (v: unknown) => (v == null ? null : String(v).slice(0, 10));

function toDto(r: PetRow): PetDto {
  const dto: PetDto = {
    id: r.id,
    householdId: r.household_id,
    name: r.name,
    species: r.species,
    breed: r.breed,
    dateOfBirth: d(r.date_of_birth),
    estimatedBirthMonth: d(r.estimated_birth_month),
    ageIsEstimated: r.age_is_estimated,
    sex: r.sex,
    neuterStatus: r.neuter_status,
    color: r.color,
    identifyingFeatures: r.identifying_features,
    microchipNumber: r.microchip_number,
    adoptionDate: d(r.adoption_date),
    hasPhoto: Boolean(r.photo_path),
    photoVersion: r.photo_path ? r.photo_path.split('/').pop()! : null,
    customNotes: r.custom_notes,
    primaryVet: r.primary_vet ? contactFromRow(r.primary_vet) : null,
    emergencyVet: r.emergency_vet ? contactFromRow(r.emergency_vet) : null,
    archivedAt: r.archived_at ? new Date(r.archived_at).toISOString() : null,
    updatedAt: new Date(r.updated_at).toISOString(),
    permissions: {
      viewHealth: r.can_health,
      editRecords: r.can_edit,
      viewInsurance: r.can_insurance,
      viewExpenses: r.can_view_expenses,
      manageExpenses: r.can_manage_expenses,
      viewDocuments: r.can_view_docs,
      manageDocuments: r.can_manage_docs,
      completeTasks: r.can_complete,
      delete: r.is_owner,
    },
  };
  // Field-level privacy: health and insurance details only for people allowed to see them.
  if (r.can_health) {
    dto.allergies = r.allergies;
    dto.sensitivities = r.sensitivities;
    dto.medicalConditions = r.medical_conditions;
    dto.specialCareNotes = r.special_care_notes;
    dto.latestWeight = r.latest_weight ? weightFromRow(r.latest_weight) : null;
  }
  if (r.can_insurance) {
    dto.insuranceProvider = r.insurance_provider;
    dto.insurancePolicySummary = r.insurance_policy_summary;
  }
  return dto;
}

async function selectPets(
  tx: Tx,
  where: { id?: string; includeArchived?: boolean },
): Promise<PetRow[]> {
  return tx<PetRow[]>`
    select p.*,
           public.pp_has_pet_perm(p.id, 'view_health')    as can_health,
           public.pp_has_pet_perm(p.id, 'edit_records')   as can_edit,
           public.pp_has_pet_perm(p.id, 'view_insurance') as can_insurance,
           public.pp_has_pet_perm(p.id, 'view_expenses') as can_view_expenses,
           public.pp_has_pet_perm(p.id, 'manage_expenses') as can_manage_expenses,
           public.pp_has_pet_perm(p.id, 'view_documents') as can_view_docs,
           public.pp_has_pet_perm(p.id, 'manage_documents') as can_manage_docs,
           public.pp_has_pet_perm(p.id, 'complete_tasks') as can_complete,
           public.pp_is_household_owner(p.household_id)   as is_owner,
           (select to_jsonb(c) from (select id, kind, name, organization, phone, after_hours_phone, email::text as email,
                                            website, address, notes
                                     from public.contacts where id = p.primary_vet_id) c) as primary_vet,
           (select to_jsonb(c) from (select id, kind, name, organization, phone, after_hours_phone, email::text as email,
                                            website, address, notes
                                     from public.contacts where id = p.emergency_vet_id) c) as emergency_vet,
           (select to_jsonb(w) from (select id, measured_on, weight, unit, notes, provenance
                                     from public.weight_measurements
                                     where pet_id = p.id order by measured_on desc, created_at desc limit 1) w) as latest_weight
    from public.pets p
    where true
      ${where.id ? tx`and p.id = ${where.id}` : tx``}
      ${where.includeArchived ? tx`` : tx`and p.archived_at is null`}
    order by p.archived_at nulls first, p.created_at`;
}

async function loadPet(tx: Tx, id: string): Promise<PetDto> {
  const [row] = await selectPets(tx, { id, includeArchived: true });
  if (!row) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
  return toDto(row);
}

export async function listPets(
  ctx: AuthContext,
  opts: { includeArchived?: boolean } = {},
): Promise<PetDto[]> {
  return withUser(ctx, async (tx) => (await selectPets(tx, opts)).map(toDto));
}

export async function getPet(ctx: AuthContext, id: string): Promise<PetDto> {
  return withUser(ctx, (tx) => loadPet(tx, id));
}

/** The household new pets go into: one the caller owns or helps run (owner/family). */
async function targetHousehold(
  tx: Tx,
  ctx: AuthContext,
  requested?: string,
): Promise<{ id: string; timezone: string }> {
  const rows = await tx<{ id: string; timezone: string; role: string }[]>`
    select h.id, h.timezone, m.role from public.household_members m join public.households h on h.id = m.household_id
    where m.user_id = ${ctx.userId} and m.status = 'active' and m.role in ('owner', 'family')
    order by (m.role = 'owner') desc, h.created_at`;
  const pick = requested ? rows.find((r) => r.id === requested) : rows[0];
  if (!pick) throw new AppError('FORBIDDEN', 'You need to create a household before adding pets.');
  return pick;
}

function columnsFrom(
  input: Partial<PetCreate> | PetUpdate,
  today: string,
): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  const set = (col: string, v: unknown) => {
    if (v !== undefined) c[col] = v;
  };
  set('name', input.name);
  set('species', input.species);
  set('breed', input.breed);
  set('sex', input.sex);
  set('neuter_status', input.neuterStatus);
  set('color', input.color);
  set('identifying_features', input.identifyingFeatures);
  set('microchip_number', input.microchipNumber);
  set('adoption_date', input.adoptionDate);
  set('allergies', input.allergies);
  set('sensitivities', input.sensitivities);
  set('medical_conditions', input.medicalConditions);
  set('special_care_notes', input.specialCareNotes);
  set('primary_vet_id', input.primaryVetId);
  set('emergency_vet_id', input.emergencyVetId);
  set('insurance_provider', input.insuranceProvider);
  set('insurance_policy_summary', input.insurancePolicySummary);
  set('custom_notes', input.customNotes);
  // Birth date and estimated age are mutually exclusive.
  if (input.dateOfBirth !== undefined || input.estimatedAge !== undefined) {
    if (input.dateOfBirth) {
      c.date_of_birth = input.dateOfBirth;
      c.estimated_birth_month = null;
      c.age_is_estimated = false;
    } else if (input.estimatedAge) {
      c.date_of_birth = null;
      c.estimated_birth_month = estimatedBirthMonth(input.estimatedAge, today);
      c.age_is_estimated = true;
    } else {
      c.date_of_birth = null;
      c.estimated_birth_month = null;
      c.age_is_estimated = false;
    }
  }
  return c;
}

export async function createPet(
  ctx: AuthContext,
  input: PetCreate,
  householdId?: string,
): Promise<PetDto> {
  return withUser(ctx, async (tx) => {
    const h = await targetHousehold(tx, ctx, householdId);
    // ID is generated here: a RETURNING clause would be checked against the read policy,
    // which can't see the brand-new row inside the same statement.
    const id = crypto.randomUUID();
    const cols = {
      ...columnsFrom(input, todayIn(h.timezone)),
      id,
      household_id: h.id,
      created_by: ctx.userId,
    };
    await tx`insert into public.pets ${tx(cols)}`;
    const row = { id };
    if (input.initialWeight) {
      await tx`insert into public.weight_measurements (household_id, pet_id, measured_on, weight, unit)
               values (${h.id}, ${row!.id}, ${todayIn(h.timezone)}, ${input.initialWeight.weight}, ${input.initialWeight.unit})`;
    }
    return loadPet(tx, row!.id);
  });
}

export async function updatePet(ctx: AuthContext, id: string, input: PetUpdate): Promise<PetDto> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      {
        household_id: string;
        tz: string;
        date_of_birth: string | null;
        adoption_date: string | null;
      }[]
    >`
      select p.household_id, h.timezone as tz, p.date_of_birth::text, p.adoption_date::text
      from public.pets p join public.households h on h.id = p.household_id where p.id = ${id}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    const cols = columnsFrom(input, todayIn(pet.tz));
    const dob =
      (cols.date_of_birth as string | null | undefined) ??
      (cols.date_of_birth === null ? null : pet.date_of_birth);
    const adopt =
      (cols.adoption_date as string | null | undefined) ??
      (cols.adoption_date === null ? null : pet.adoption_date);
    if (dob && adopt && adopt < dob) {
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { adoptionDate: 'The adoption date is before the birth date.' },
      });
    }
    const keys = Object.keys(cols);
    if (keys.length) {
      const res = await tx`update public.pets set ${tx(cols, keys)} where id = ${id} returning id`;
      if (!res.length)
        throw new AppError('FORBIDDEN', 'You don’t have permission to edit this pet.');
    }
    return loadPet(tx, id);
  });
}

export async function setArchived(
  ctx: AuthContext,
  id: string,
  archived: boolean,
): Promise<PetDto> {
  return withUser(ctx, async (tx) => {
    const [owner] = await tx<{ ok: boolean }[]>`
      select public.pp_is_household_owner(household_id) as ok from public.pets where id = ${id}`;
    if (!owner) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    if (!owner.ok) throw new AppError('FORBIDDEN', 'Only the household owner can archive pets.');
    await tx`update public.pets set archived_at = ${archived ? new Date() : null} where id = ${id}`;
    return loadPet(tx, id);
  });
}

export async function deletePet(ctx: AuthContext, id: string, confirmName: string): Promise<void> {
  const photoPath = await withUser(ctx, async (tx) => {
    const [pet] = await tx<{ name: string; photo_path: string | null; owner: boolean }[]>`
      select name, photo_path, public.pp_is_household_owner(household_id) as owner from public.pets where id = ${id}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    if (!pet.owner) throw new AppError('FORBIDDEN', 'Only the household owner can delete pets.');
    if (pet.name.trim().toLowerCase() !== confirmName.trim().toLowerCase()) {
      throw new AppError('VALIDATION_FAILED', undefined, {
        fields: { confirmName: `Type “${pet.name}” to confirm.` },
      });
    }
    await tx`delete from public.pets where id = ${id}`;
    return pet.photo_path;
  });
  if (photoPath) await removePhotoFiles(photoPath);
}

// ── Photos ──────────────────────────────────────────────────────────────────
const photoFiles = (base: string) => [`${base}-1024.jpg`, `${base}-256.jpg`];

async function removePhotoFiles(base: string) {
  try {
    await fileStore().remove('pet-photos', photoFiles(base));
  } catch {
    // Best effort; an orphaned private file is cleaned by the purge job (Phase 3 jobs).
  }
}

export async function setPetPhoto(
  ctx: AuthContext,
  id: string,
  bytes: Uint8Array,
): Promise<PetDto> {
  const processed = await processPetPhoto(bytes);
  const { base, previous } = await withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { household_id: string; photo_path: string | null; can_edit: boolean }[]
    >`
      select household_id, photo_path, public.pp_has_pet_perm(id, 'edit_records') as can_edit from public.pets where id = ${id}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    if (!pet.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s photo.');
    return {
      base: `household/${pet.household_id}/pet/${id}/${crypto.randomUUID()}`,
      previous: pet.photo_path,
    };
  });
  const [large, thumb] = photoFiles(base) as [string, string];
  await fileStore().put('pet-photos', large, processed.large, 'image/jpeg');
  await fileStore().put('pet-photos', thumb, processed.thumb, 'image/jpeg');
  const dto = await withUser(ctx, async (tx) => {
    await tx`update public.pets set photo_path = ${base} where id = ${id}`;
    return loadPet(tx, id);
  });
  if (previous) await removePhotoFiles(previous);
  return dto;
}

export async function removePetPhoto(ctx: AuthContext, id: string): Promise<PetDto> {
  const { dto, previous } = await withUser(ctx, async (tx) => {
    const [pet] = await tx<{ photo_path: string | null; can_edit: boolean }[]>`
      select photo_path, public.pp_has_pet_perm(id, 'edit_records') as can_edit from public.pets where id = ${id}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    if (!pet.can_edit)
      throw new AppError('FORBIDDEN', 'You don’t have permission to change this pet’s photo.');
    await tx`update public.pets set photo_path = null where id = ${id}`;
    return { dto: await loadPet(tx, id), previous: pet.photo_path };
  });
  if (previous) await removePhotoFiles(previous);
  return dto;
}

/** Returns the photo bytes only if the caller can see the pet (RLS). */
export async function readPetPhoto(
  ctx: AuthContext,
  id: string,
  size: 'large' | 'thumb',
): Promise<Uint8Array> {
  const base = await withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { photo_path: string | null }[]
    >`select photo_path from public.pets where id = ${id}`;
    if (!pet?.photo_path) throw new AppError('NOT_FOUND', 'No photo.');
    return pet.photo_path;
  });
  const bytes = await fileStore().get('pet-photos', `${base}-${size === 'large' ? 1024 : 256}.jpg`);
  if (!bytes) throw new AppError('NOT_FOUND', 'No photo.');
  return bytes;
}

// ── Weights ─────────────────────────────────────────────────────────────────
export async function listWeights(ctx: AuthContext, petId: string): Promise<WeightDto[]> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { ok: boolean }[]
    >`select public.pp_has_pet_perm(id, 'view_health') as ok from public.pets where id = ${petId}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    if (!pet.ok)
      throw new AppError(
        'FORBIDDEN',
        'You don’t have permission to see this pet’s health details.',
      );
    const rows = await tx<WeightRow[]>`
      select id, measured_on::text, weight, unit, notes, provenance from public.weight_measurements
      where pet_id = ${petId} order by measured_on desc, created_at desc limit 500`;
    return rows.map(weightFromRow);
  });
}

export async function addWeight(
  ctx: AuthContext,
  petId: string,
  input: WeightInput,
): Promise<WeightDto> {
  return withUser(ctx, async (tx) => {
    const [pet] = await tx<
      { household_id: string }[]
    >`select household_id from public.pets where id = ${petId}`;
    if (!pet) throw new AppError('NOT_FOUND', 'We couldn’t find that pet.');
    const [row] = await tx<WeightRow[]>`
      insert into public.weight_measurements (household_id, pet_id, measured_on, weight, unit, notes)
      values (${pet.household_id}, ${petId}, ${input.measuredOn}, ${input.weight}, ${input.unit}, ${input.notes ?? null})
      returning id, measured_on::text, weight, unit, notes, provenance`;
    return weightFromRow(row!);
  });
}

export async function updateWeight(
  ctx: AuthContext,
  weightId: string,
  input: WeightInput,
): Promise<WeightDto> {
  return withUser(ctx, async (tx) => {
    const [row] = await tx<WeightRow[]>`
      update public.weight_measurements
      set measured_on = ${input.measuredOn}, weight = ${input.weight}, unit = ${input.unit}, notes = ${input.notes ?? null}
      where id = ${weightId}
      returning id, measured_on::text, weight, unit, notes, provenance`;
    if (!row) throw new AppError('NOT_FOUND', 'We couldn’t find that weight entry.');
    return weightFromRow(row);
  });
}

export async function deleteWeight(ctx: AuthContext, weightId: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const res =
      await tx`delete from public.weight_measurements where id = ${weightId} returning id`;
    if (!res.length) throw new AppError('NOT_FOUND', 'We couldn’t find that weight entry.');
  });
}

export type { ContactDto };
