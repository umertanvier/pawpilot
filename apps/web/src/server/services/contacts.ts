import 'server-only';
import { AppError, type ContactDto, type contactInputSchema } from '@pawpilot/shared';
import type { z } from 'zod';
import type { AuthContext } from '../auth';
import { withUser, type Tx } from '../db';

type ContactInput = z.output<typeof contactInputSchema>;

export interface ContactRow {
  id: string;
  kind: ContactDto['kind'];
  name: string;
  organization: string | null;
  phone: string | null;
  after_hours_phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  notes: string | null;
}

export const contactFromRow = (c: ContactRow): ContactDto => ({
  id: c.id,
  kind: c.kind,
  name: c.name,
  organization: c.organization,
  phone: c.phone,
  afterHoursPhone: c.after_hours_phone,
  email: c.email,
  website: c.website,
  address: c.address,
  notes: c.notes,
});

const cols = (i: ContactInput) => ({
  kind: i.kind,
  name: i.name,
  organization: i.organization ?? null,
  phone: i.phone,
  after_hours_phone: i.afterHoursPhone,
  email: i.email,
  website: i.website,
  address: i.address ?? null,
  notes: i.notes ?? null,
});

const SELECT = (tx: Tx) =>
  tx`id, kind, name, organization, phone, after_hours_phone, email::text as email, website, address, notes`;

async function manageableHousehold(tx: Tx, ctx: AuthContext): Promise<string> {
  const [h] = await tx<{ id: string }[]>`
    select household_id as id from public.household_members
    where user_id = ${ctx.userId} and status = 'active' and role in ('owner', 'family')
    order by (role = 'owner') desc limit 1`;
  if (!h) throw new AppError('FORBIDDEN', 'You need to create a household first.');
  return h.id;
}

export async function listContacts(ctx: AuthContext): Promise<ContactDto[]> {
  return withUser(ctx, async (tx) => {
    const rows = await tx<
      ContactRow[]
    >`select ${SELECT(tx)} from public.contacts order by kind, lower(name)`;
    return rows.map(contactFromRow);
  });
}

export async function createContact(ctx: AuthContext, input: ContactInput): Promise<ContactDto> {
  return withUser(ctx, async (tx) => {
    const householdId = await manageableHousehold(tx, ctx);
    const c = { ...cols(input), household_id: householdId };
    const [row] = await tx<
      ContactRow[]
    >`insert into public.contacts ${tx(c)} returning ${SELECT(tx)}`;
    return contactFromRow(row!);
  });
}

export async function updateContact(
  ctx: AuthContext,
  id: string,
  input: ContactInput,
): Promise<ContactDto> {
  return withUser(ctx, async (tx) => {
    const c = cols(input);
    const [row] = await tx<
      ContactRow[]
    >`update public.contacts set ${tx(c)} where id = ${id} returning ${SELECT(tx)}`;
    if (!row) throw new AppError('NOT_FOUND', 'We couldn’t find that contact.');
    return contactFromRow(row);
  });
}

export async function deleteContact(ctx: AuthContext, id: string): Promise<void> {
  await withUser(ctx, async (tx) => {
    const res = await tx`delete from public.contacts where id = ${id} returning id`;
    if (!res.length) throw new AppError('NOT_FOUND', 'We couldn’t find that contact.');
  });
}
