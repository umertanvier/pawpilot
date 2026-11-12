/**
 * Household roles and per-pet permission flags (SECURITY_PLAN.md §4).
 * The database is the real security boundary (RLS); these helpers keep the UI and API
 * consistent with it. Names here mirror the `pet_permissions` columns exactly.
 */

export const HOUSEHOLD_ROLES = ['owner', 'family', 'caregiver', 'sitter'] as const;
export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];

export const PET_PERMISSIONS = [
  'view',
  'view_health',
  'view_documents',
  'manage_documents',
  'edit_records',
  'complete_tasks',
  'view_expenses',
  'manage_expenses',
  'view_insurance',
  'manage_sharing',
  'invite',
] as const;
export type PetPermission = (typeof PET_PERMISSIONS)[number];

export type PermissionFlags = Record<PetPermission, boolean>;

const none: PermissionFlags = {
  view: false,
  view_health: false,
  view_documents: false,
  manage_documents: false,
  edit_records: false,
  complete_tasks: false,
  view_expenses: false,
  manage_expenses: false,
  view_insurance: false,
  manage_sharing: false,
  invite: false,
};

/** Least-privilege defaults applied when someone joins with a role. Owner can customise. */
export const ROLE_TEMPLATES: Record<HouseholdRole, PermissionFlags> = {
  owner: Object.fromEntries(PET_PERMISSIONS.map((p) => [p, true])) as PermissionFlags,
  family: {
    ...none,
    view: true,
    view_health: true,
    view_documents: true,
    manage_documents: true,
    edit_records: true,
    complete_tasks: true,
  },
  caregiver: { ...none, view: true, view_health: true, complete_tasks: true },
  sitter: { ...none, view: true, complete_tasks: true },
};

export const ROLE_LABELS: Record<HouseholdRole, string> = {
  owner: 'Owner',
  family: 'Family member',
  caregiver: 'Caregiver',
  sitter: 'Pet sitter',
};

/** Enforce internal consistency: managing implies viewing. Mirrors DB check constraints. */
export function normalizePermissions(flags: Partial<PermissionFlags>): PermissionFlags {
  const f: PermissionFlags = { ...none, ...flags };
  if (f.manage_documents) f.view_documents = true;
  if (f.manage_expenses) f.view_expenses = true;
  if (f.view_health || f.view_documents || f.edit_records || f.complete_tasks) f.view = true;
  return f;
}

export function hasPermission(
  role: HouseholdRole,
  flags: Partial<PermissionFlags> | null,
  perm: PetPermission,
): boolean {
  if (role === 'owner') return true;
  if (!flags) return false;
  return normalizePermissions(flags)[perm];
}
