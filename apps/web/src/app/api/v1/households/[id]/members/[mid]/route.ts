import { memberRoleSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { changeRole, listMembers, removeMember } from '@/server/services/members';

/** Owner changes a member's role (family ⇄ caregiver). */
export const PATCH = apiRoute(
  { auth: 'required', body: memberRoleSchema, rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, body, params }) => {
    await changeRole(auth!, parseId(params.id), parseId(params.mid), body.role);
    return (await listMembers(auth!, parseId(params.id))).find((m) => m.id === params.mid);
  },
);

/** Owner removes a member — or a member removes themselves (leaves). */
export const DELETE = apiRoute(
  { auth: 'required', rateLimit: { name: 'general', by: 'user' } },
  async ({ auth, params }) => {
    await removeMember(auth!, parseId(params.id), parseId(params.mid));
    return { ok: true };
  },
);
