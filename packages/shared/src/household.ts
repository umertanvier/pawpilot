import { z } from 'zod';
import type { OccurrenceStatus } from './health';
import { recurrenceSchema } from './health';
import { PET_PERMISSIONS, type HouseholdRole, type PermissionFlags } from './permissions';
import { isIsoDate, isTimeOfDay } from './schedule';
import { emailSchema } from './schemas';

/**
 * Phase 5 — Household & caregivers: invitations, members and permissions, care tasks,
 * Sitter Mode, handover reports, share links, the activity feed.
 */

const trimmed = (max: number) => z.string().trim().max(max);
const optText = (max: number) => trimmed(max).nullable().optional();
const isoDate = z.string().refine(isIsoDate, 'Use the date picker.');
const timeOfDay = z.string().refine(isTimeOfDay, 'Choose a time.');
const isoInstant = z.iso.datetime({ offset: true });

export const INVITABLE_ROLES = ['family', 'caregiver', 'sitter'] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const ROLE_DESCRIPTION: Record<HouseholdRole, string> = {
  owner: 'Runs the household, billing and who has access.',
  family: 'Sees and edits health records and documents; can add tasks and assign them.',
  caregiver:
    'Sees health details for the pets you choose and can log doses and tasks. Can’t edit records.',
  sitter: 'Temporary access to selected pets and instructions, only between the dates you set.',
};

/** Plain-English names for each per-pet permission, in the order the editor shows them. */
export const PERMISSION_LABEL: Record<(typeof PET_PERMISSIONS)[number], string> = {
  view: 'See this pet',
  view_health: 'See health details',
  complete_tasks: 'Log doses and mark tasks done',
  edit_records: 'Add and edit records',
  view_documents: 'See documents',
  manage_documents: 'Upload and manage documents',
  view_expenses: 'See expenses',
  manage_expenses: 'Add and edit expenses',
  view_insurance: 'See insurance details',
  manage_sharing: 'Share records with vets',
  invite: 'Invite other people',
};
/** The permissions that mean something today (sharing with vets arrives in a later phase). */
export const EDITABLE_PERMISSIONS = [
  'view',
  'view_health',
  'complete_tasks',
  'edit_records',
  'view_documents',
  'manage_documents',
  'view_expenses',
  'manage_expenses',
  'view_insurance',
  'invite',
] as const;

export const permissionFlagsSchema = z
  .object(
    Object.fromEntries(PET_PERMISSIONS.map((p) => [p, z.boolean()])) as Record<
      (typeof PET_PERMISSIONS)[number],
      z.ZodBoolean
    >,
  )
  .partial();

export const petScopeSchema = z
  .array(z.object({ petId: z.uuid(), permissions: permissionFlagsSchema }))
  .max(50);

/** What a sitter may see besides the pets' profiles and their own tasks. */
export const visibleSectionsSchema = z.object({
  health: z.boolean().default(false),
  documents: z.boolean().default(false),
});
export type VisibleSections = z.output<typeof visibleSectionsSchema>;

export const inviteSchema = z
  .object({
    email: emailSchema,
    role: z.enum(INVITABLE_ROLES),
    /** Pets and flags. Omit to give the role's default flags on every pet. */
    petScope: petScopeSchema.optional(),
    sitterStartsAt: isoInstant.optional(),
    sitterExpiresAt: isoInstant.optional(),
    visibleSections: visibleSectionsSchema.default({ health: false, documents: false }),
    message: optText(500),
    expiresInDays: z.coerce.number().int().min(1).max(14).default(7),
  })
  .superRefine((v, ctx) => {
    if (v.role === 'sitter') {
      if (!v.sitterStartsAt || !v.sitterExpiresAt) {
        ctx.addIssue({
          code: 'custom',
          path: ['sitterStartsAt'],
          message: 'Choose when the sitter’s access starts and ends.',
        });
        return;
      }
      const a = Date.parse(v.sitterStartsAt);
      const b = Date.parse(v.sitterExpiresAt);
      if (b <= a)
        ctx.addIssue({
          code: 'custom',
          path: ['sitterExpiresAt'],
          message: 'Access must end after it starts.',
        });
      if (b - a > 90 * 86_400_000)
        ctx.addIssue({
          code: 'custom',
          path: ['sitterExpiresAt'],
          message: 'Sitter access can last up to 90 days.',
        });
    }
  });
export type InviteInput = z.output<typeof inviteSchema>;

export const acceptInvitationSchema = z
  .object({ token: z.string().min(20).max(200).optional(), invitationId: z.uuid().optional() })
  .refine((v) => v.token || v.invitationId, { message: 'Missing invitation.' });

export const memberRoleSchema = z.object({ role: z.enum(['family', 'caregiver']) });
export const memberPermissionsSchema = z.object({ pets: petScopeSchema });
export const transferOwnershipSchema = z.object({ memberId: z.uuid() });

// ── Care tasks ──────────────────────────────────────────────────────────────
export const TASK_TYPES = [
  'feeding',
  'walking',
  'medication',
  'grooming',
  'litter',
  'enrichment',
  'appointment',
  'custom',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  feeding: 'Feeding',
  walking: 'Walk',
  medication: 'Medication',
  grooming: 'Grooming',
  litter: 'Litter box',
  enrichment: 'Play & enrichment',
  appointment: 'Appointment',
  custom: 'Other',
};

const taskFields = {
  petId: z.uuid().nullable(),
  taskType: z.enum(TASK_TYPES),
  title: trimmed(120).min(1, 'Give the task a name.'),
  instructions: optText(4000),
  notes: optText(2000),
  startDate: isoDate,
  time: timeOfDay.nullable(),
  recurrence: recurrenceSchema.nullable(),
  untilDate: isoDate.nullable().optional(),
  leadMinutes: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(14 * 1440),
    )
    .max(4),
  requiresPhotoProof: z.boolean(),
  remind: z.boolean(),
  assigneeMemberIds: z.array(z.uuid()).max(20),
};
export const careTaskCreateSchema = z
  .object({
    ...taskFields,
    petId: taskFields.petId.default(null),
    instructions: taskFields.instructions.default(null),
    notes: taskFields.notes.default(null),
    time: taskFields.time.default('09:00'),
    recurrence: taskFields.recurrence.default(null),
    leadMinutes: taskFields.leadMinutes.default([0]),
    requiresPhotoProof: taskFields.requiresPhotoProof.default(false),
    remind: taskFields.remind.default(true),
    assigneeMemberIds: taskFields.assigneeMemberIds.default([]),
  })
  .refine((v) => !v.untilDate || v.untilDate >= v.startDate, {
    path: ['untilDate'],
    message: 'The end must be on or after the start.',
  });
export const careTaskUpdateSchema = z
  .object(taskFields)
  .partial()
  .extend({ active: z.boolean().optional() });
export type CareTaskCreateInput = z.output<typeof careTaskCreateSchema>;

export const taskCompletionSchema = z.object({
  status: z.enum(['completed', 'skipped']).default('completed'),
  /** The scheduled moment this completes (omit for an unscheduled "done it anyway"). */
  scheduledFor: isoInstant.nullable().optional(),
  note: optText(1000),
});

// ── Sitter Mode ─────────────────────────────────────────────────────────────
export const sitterAccessSchema = z
  .object({
    memberId: z.uuid(),
    startsAt: isoInstant,
    expiresAt: isoInstant,
    petIds: z.array(z.uuid()).min(1, 'Choose at least one pet.').max(50),
    visibleSections: visibleSectionsSchema.default({ health: false, documents: false }),
    label: optText(80),
  })
  .refine((v) => Date.parse(v.expiresAt) > Date.parse(v.startsAt), {
    path: ['expiresAt'],
    message: 'Access must end after it starts.',
  })
  .refine((v) => Date.parse(v.expiresAt) - Date.parse(v.startsAt) <= 90 * 86_400_000, {
    path: ['expiresAt'],
    message: 'Sitter access can last up to 90 days.',
  });
export const sitterAccessUpdateSchema = z.object({
  expiresAt: isoInstant.optional(),
  petIds: z.array(z.uuid()).min(1).max(50).optional(),
  visibleSections: visibleSectionsSchema.optional(),
  label: optText(80),
});
export const sitterInstructionsSchema = z.object({
  feeding: optText(4000),
  medication: optText(4000),
  careNotes: optText(4000),
  emergencyNotes: optText(4000),
  houseNotes: optText(4000),
  ownerContact: optText(500),
});

// ── Handover report & share links ───────────────────────────────────────────
export const HANDOVER_SECTIONS = [
  'profile',
  'feeding',
  'medications',
  'schedule',
  'health',
  'emergency',
  'vet',
  'appointments',
  'responsibilities',
  'notes',
] as const;
export type HandoverSection = (typeof HANDOVER_SECTIONS)[number];
export const HANDOVER_SECTION_LABEL: Record<HandoverSection, string> = {
  profile: 'Pet profile',
  feeding: 'Feeding instructions',
  medications: 'Medication instructions',
  schedule: 'Daily schedule',
  health: 'Important health information',
  emergency: 'Emergency contacts',
  vet: 'Veterinary details',
  appointments: 'Upcoming appointments',
  responsibilities: 'Who does what',
  notes: 'Other notes',
};
const sectionSchema = z.object({
  included: z.boolean().default(true),
  text: trimmed(6000).nullable().default(null),
});
export const handoverSchema = z.object({
  title: trimmed(120).min(1, 'Give the report a title.'),
  petIds: z.array(z.uuid()).min(1, 'Choose at least one pet.').max(20),
  sections: z.partialRecord(z.enum(HANDOVER_SECTIONS), sectionSchema).default({}),
  sitterAccessId: z.uuid().nullable().default(null),
  validFrom: isoDate.nullable().default(null),
  validUntil: isoDate.nullable().default(null),
});
export const handoverUpdateSchema = handoverSchema.partial();
export const shareLinkCreateSchema = z.object({
  expiresInDays: z.coerce.number().int().min(1).max(90).default(14),
  passcode: z.string().min(4).max(32).nullable().default(null),
  allowDownloads: z.boolean().default(true),
});
export const shareViewSchema = z.object({ passcode: z.string().max(32).optional() });

// ── Activity feed ───────────────────────────────────────────────────────────
export const activityQuerySchema = z.object({
  petId: z.uuid().optional(),
  actorId: z.uuid().optional(),
  action: z.string().max(60).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  before: isoInstant.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

// ── DTOs ────────────────────────────────────────────────────────────────────
export interface MemberPetPermissionDto {
  petId: string;
  petName: string;
  permissions: PermissionFlags;
}
export interface SitterAccessDto {
  id: string;
  memberId: string;
  memberName: string;
  label: string | null;
  startsAt: string;
  expiresAt: string;
  revokedAt: string | null;
  petIds: string[];
  visibleSections: VisibleSections;
  /** 'upcoming' | 'active' | 'ended' | 'revoked' */
  state: 'upcoming' | 'active' | 'ended' | 'revoked';
  hasInstructions: boolean;
  createdAt: string;
}
export interface MemberDto {
  id: string;
  userId: string;
  name: string;
  /** Only shown to the owner. */
  email: string | null;
  hasAvatar: boolean;
  role: HouseholdRole;
  isYou: boolean;
  joinedAt: string;
  pets: MemberPetPermissionDto[];
  sitterAccess: SitterAccessDto[];
}
export interface InvitationDto {
  id: string;
  email: string;
  role: InvitableRole;
  status: 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';
  petScope: { petId: string; permissions: Partial<PermissionFlags> }[];
  sitterStartsAt: string | null;
  sitterExpiresAt: string | null;
  message: string | null;
  invitedBy: string | null;
  expiresAt: string;
  lastSentAt: string | null;
  resentCount: number;
  createdAt: string;
  /** Returned only right after creating or resending — never stored. */
  link?: string;
  emailSent?: boolean;
}
export interface InvitationPreviewDto {
  householdName: string;
  inviterName: string | null;
  role: InvitableRole;
  petNames: string[];
  message: string | null;
  sitterStartsAt: string | null;
  sitterExpiresAt: string | null;
  expiresAt: string;
  /** The signed-in person's email matches the invitation. */
  emailMatches: boolean | null;
  status: InvitationDto['status'];
}
export interface TaskCompletionDto {
  id: string;
  status: 'completed' | 'skipped';
  completedAt: string;
  completedBy: string | null;
  note: string | null;
  hasPhoto: boolean;
  scheduledFor: string | null;
}
export interface CareTaskDto {
  id: string;
  householdId: string;
  petId: string | null;
  petName: string | null;
  taskType: TaskType;
  title: string;
  instructions: string | null;
  notes: string | null;
  startDate: string;
  time: string | null;
  rrule: string | null;
  recurrenceText: string;
  untilDate: string | null;
  timezone: string;
  leadMinutes: number[];
  requiresPhotoProof: boolean;
  remind: boolean;
  reminderId: string | null;
  active: boolean;
  sitterAccessId: string | null;
  assignees: { memberId: string; name: string }[];
  nextDue: string | null;
  nextDueStatus: OccurrenceStatus | null;
  recentCompletions: TaskCompletionDto[];
  canEdit: boolean;
  canComplete: boolean;
  createdAt: string;
}
export interface SitterInstructionsDto {
  sitterAccessId: string;
  feeding: string | null;
  medication: string | null;
  careNotes: string | null;
  emergencyNotes: string | null;
  houseNotes: string | null;
  ownerContact: string | null;
  updatedAt: string | null;
}
export interface MatrixCellDto {
  memberId: string;
  count: number;
  overdue: number;
}
export interface MatrixRowDto {
  key: string;
  responsibility: string;
  petId: string | null;
  petName: string | null;
  kind: 'task' | 'medication' | 'preventive' | 'appointment';
  frequency: string;
  nextDue: string | null;
  nextStatus: string | null;
  cells: MatrixCellDto[];
  unassigned: boolean;
  overlapping: boolean;
  link: string | null;
}
export interface ResponsibilityMatrixDto {
  members: { memberId: string; name: string; role: HouseholdRole; isSitter: boolean }[];
  rows: MatrixRowDto[];
  unassignedCount: number;
  overlapCount: number;
}
export interface HandoverReportDto {
  id: string;
  title: string;
  petIds: string[];
  petNames: string[];
  sections: Record<string, { included: boolean; text: string | null }>;
  sitterAccessId: string | null;
  validFrom: string | null;
  validUntil: string | null;
  updatedAt: string;
  createdAt: string;
  shareLinks: ShareLinkDto[];
}
export interface ShareLinkDto {
  id: string;
  kind: string;
  subjectId: string;
  expiresAt: string;
  revokedAt: string | null;
  hasPasscode: boolean;
  allowDownloads: boolean;
  accessCount: number;
  lastAccessedAt: string | null;
  createdAt: string;
  /** Returned once, right after creation. */
  url?: string;
}
export interface ActivityEntryDto {
  id: string;
  at: string;
  actor: string;
  action: string;
  /** Plain-English sentence. */
  text: string;
  entityType: string;
  entityId: string | null;
  petId: string | null;
  petName: string | null;
  details: Record<string, unknown>;
}

/** Plain-English wording for audit actions (fallback: humanized action name). */
export function describeActivity(
  action: string,
  entityType: string,
  details: Record<string, unknown>,
  petName: string | null,
): string {
  const pet = petName ? ` for ${petName}` : '';
  const title = typeof details.title === 'string' ? ` “${details.title}”` : '';
  const map: Record<string, string> = {
    'care_task.created': `added a task${title}${pet}`,
    'care_task.updated': `changed a task${title}${pet}`,
    'care_task.deleted': `removed a task${pet}`,
    'task_completion.created':
      details.status === 'skipped' ? `skipped a task${pet}` : `completed a task${pet}`,
    'task_completion.deleted': `undid a task completion${pet}`,
    'medication_log.created':
      details.status === 'skipped' ? `logged a skipped dose${pet}` : `logged a dose as given${pet}`,
    'medication_log.deleted': `undid a dose log${pet}`,
    'medication.created': `added a medication${pet}`,
    'medication.updated': `changed a medication${pet}`,
    'medication.deleted': `removed a medication${pet}`,
    'vaccination.created': `added a vaccination${pet}`,
    'vaccination.updated': `changed a vaccination${pet}`,
    'health_record.created': `added a health record${pet}`,
    'health_record.updated': `edited a health record${pet}`,
    'appointment.created': `added an appointment${pet}`,
    'appointment.updated': `changed an appointment${pet}`,
    'preventive_care.created': `set up preventive care${pet}`,
    'preventive_care.updated': `changed preventive care${pet}`,
    'pet.created': `added ${petName ?? 'a pet'}`,
    'pet.updated': `updated ${petName ?? 'a pet'}’s profile`,
    'document.created': `uploaded a document${pet}`,
    'member.invited': `invited ${typeof details.email === 'string' ? details.email : 'someone'} as ${String(details.role ?? 'a member')}`,
    'member.joined': `joined the household as ${String(details.role ?? 'a member')}`,
    'member.role_changed': `changed a member’s role to ${String(details.role ?? '')}`,
    'member.removed': 'removed a member from the household',
    'member.left': 'left the household',
    'invitation.revoked': 'revoked an invitation',
    'invitation.resent': 'resent an invitation',
    'invitation.declined': 'declined an invitation',
    'permissions.created': `set pet permissions${pet}`,
    'permissions.updated': `changed pet permissions${pet}`,
    'permissions.deleted': `removed pet permissions${pet}`,
    'sitter_access.created': 'set up sitter access',
    'sitter_access.updated':
      typeof details.changed_fields === 'object' &&
      JSON.stringify(details.changed_fields).includes('revoked_at')
        ? 'revoked sitter access'
        : 'changed sitter access',
    'sitter_access.started': 'sitter access began',
    'sitter_access.ended': 'sitter access ended',
    'handover_report.created': 'created a handover report',
    'handover_report.updated': 'edited a handover report',
    'share_link.created': 'shared a link',
    'share_link.updated': 'turned off a shared link',
    'household.ownership_transferred': 'handed over ownership of the household',
    'household.updated': 'changed household settings',
  };
  return map[action] ?? `${action.replace(/[._]/g, ' ')}${pet}`;
}

export const ACTIVITY_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Everything' },
  { value: 'task_completion.', label: 'Tasks done' },
  { value: 'medication_log.', label: 'Doses logged' },
  { value: 'member.', label: 'Members' },
  { value: 'sitter_access.', label: 'Sitter access' },
  { value: 'permissions.', label: 'Permissions' },
  { value: 'document.', label: 'Documents' },
];

export type { HouseholdRole, PermissionFlags };
