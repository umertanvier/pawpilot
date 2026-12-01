/**
 * Health & care (Phase 4): health records, medications, vaccinations, preventive care,
 * appointments, calendar, reminders and notifications. Shared by web, mobile and API.
 *
 * Safety rules baked in here (PRODUCT_SPEC.md §8):
 *  • Doses and frequencies are stored and shown EXACTLY as entered/prescribed — never computed.
 *  • Vaccine "next due" dates come only from the owner or a confirmed document — never invented.
 *  • An unanswered reminder is never shown as "not given".
 */
import { z } from 'zod';
import { isoDate, latestAllowedDate } from './pets';
import { isTimeOfDay, type Freq } from './schedule';

// ── Provenance ──────────────────────────────────────────────────────────────
export const PROVENANCES = [
  'owner_entered',
  'document_confirmed',
  'ai_unconfirmed',
  'system',
] as const;
export type Provenance = (typeof PROVENANCES)[number];
export const PROVENANCE_LABEL: Record<Provenance, string> = {
  owner_entered: 'Entered by your household',
  document_confirmed: 'From a document you confirmed',
  ai_unconfirmed: 'Read by AI — not confirmed',
  system: 'Added by PawPilot',
};

// ── Health records ──────────────────────────────────────────────────────────
export const HEALTH_RECORD_TYPES = [
  'vet_visit',
  'vaccination',
  'medication',
  'treatment',
  'procedure',
  'surgery',
  'lab_report',
  'weight',
  'allergy',
  'observation',
  'follow_up',
  'other',
] as const;
export type HealthRecordType = (typeof HEALTH_RECORD_TYPES)[number];
export const HEALTH_RECORD_TYPE_LABEL: Record<HealthRecordType, string> = {
  vet_visit: 'Vet visit',
  vaccination: 'Vaccination',
  medication: 'Medication',
  treatment: 'Treatment',
  procedure: 'Procedure',
  surgery: 'Surgery',
  lab_report: 'Lab result',
  weight: 'Weight',
  allergy: 'Allergy',
  observation: 'Observation',
  follow_up: 'Follow-up instructions',
  other: 'Other',
};
/** Types stored in the general health_records table (the others have their own sections). */
export const RECORD_TABLE_TYPES = [
  'vet_visit',
  'treatment',
  'procedure',
  'surgery',
  'lab_report',
  'allergy',
  'observation',
  'follow_up',
  'other',
] as const;
export type RecordTableType = (typeof RECORD_TABLE_TYPES)[number];

const text = (max: number) =>
  z.string().trim().max(max, `Please keep this under ${max} characters.`);
const clearable = <T extends z.ZodType>(s: T) =>
  s.nullish().transform((v) => (v === undefined ? undefined : v === '' || v === null ? null : v));
const optText = (max: number) => clearable(text(max));
const optId = clearable(z.uuid());
const pastDate = isoDate.refine(
  (s) => s <= latestAllowedDate(),
  'This date can’t be in the future.',
);
const time = z.string().refine(isTimeOfDay, 'Use a time like 08:00.');

export const healthRecordCreateSchema = z.object({
  petId: z.uuid('Please choose a pet.'),
  recordType: z.enum(RECORD_TABLE_TYPES, 'Please choose a type.'),
  occurredOn: pastDate,
  title: text(200).min(1, 'Please add a short title.'),
  description: optText(4000),
  notes: optText(4000),
  providerContactId: optId,
  sourceDocumentId: optId,
});
export const healthRecordUpdateSchema = healthRecordCreateSchema.omit({ petId: true }).partial();
export type HealthRecordInput = z.input<typeof healthRecordCreateSchema>;

// ── Recurrence input ────────────────────────────────────────────────────────
export const FREQS = ['daily', 'weekly', 'monthly', 'yearly'] as const satisfies readonly Freq[];
export const recurrenceSchema = z.object({
  freq: z.enum(FREQS),
  interval: z.number().int().min(1, 'At least 1.').max(365),
  byWeekday: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  until: isoDate.nullish(),
  count: z.number().int().min(1).max(1000).nullish(),
});
export type RecurrenceInput = z.input<typeof recurrenceSchema>;

/** Remind N minutes before (0 = at the time). */
const leadMinutes = z
  .array(
    z
      .number()
      .int()
      .min(0)
      .max(60 * 24 * 60),
  )
  .max(4);

// ── Medications ─────────────────────────────────────────────────────────────
export const MED_STATUSES = ['active', 'completed', 'discontinued'] as const;
export type MedStatus = (typeof MED_STATUSES)[number];
export const MED_STATUS_LABEL: Record<MedStatus, string> = {
  active: 'Active',
  completed: 'Finished',
  discontinued: 'Stopped',
};

export const medicationScheduleSchema = z.object({
  times: z.array(time).min(1, 'Add at least one time.').max(8, 'Up to 8 times a day.'),
  recurrence: recurrenceSchema,
  startsOn: isoDate,
  endsOn: isoDate.nullish(),
  leadMinutes: leadMinutes.default([0]),
  remind: z.boolean().default(true),
});

const medicationFields = {
  name: text(120).min(1, 'Please enter the medication name.'),
  dosageText: text(300).min(1, 'Enter the dose exactly as written on the label, e.g. “1 tablet”.'),
  frequencyText: text(300).min(1, 'Enter how often, as written, e.g. “twice daily with food”.'),
  startDate: clearable(isoDate),
  endDate: clearable(isoDate),
  instructions: optText(2000),
  prescribingVetContactId: optId,
  prescribingVetName: optText(120),
  notes: optText(2000),
  prescriptionDocumentId: optId,
  refillQuantity: optText(80),
  refillsRemaining: clearable(z.number().int().min(0).max(99)),
  refillDueOn: clearable(isoDate),
  refillReminderDaysBefore: clearable(z.number().int().min(0).max(60)),
};
export const medicationCreateSchema = z
  .object({
    petId: z.uuid('Please choose a pet.'),
    ...medicationFields,
    schedule: medicationScheduleSchema.nullish(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'The end date must be on or after the start date.',
  });
export const medicationUpdateSchema = z
  .object({ ...medicationFields, schedule: medicationScheduleSchema.nullish() })
  .partial()
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'The end date must be on or after the start date.',
  });
export type MedicationInput = z.input<typeof medicationCreateSchema>;

export const discontinueSchema = z.object({
  reason: optText(500),
  status: z.enum(['completed', 'discontinued']).default('discontinued'),
});

export const ADMIN_STATUSES = ['given', 'skipped'] as const;
export const medicationLogSchema = z.object({
  status: z.enum(ADMIN_STATUSES),
  occurrenceId: z.uuid().nullish(),
  administeredAt: z.iso.datetime({ offset: true }).nullish(),
  note: optText(500),
  skipReason: optText(300),
});

export const refillSchema = z.object({
  refilledOn: pastDate,
  quantity: optText(80),
  notes: optText(500),
  nextRefillDueOn: clearable(isoDate),
  refillsRemaining: clearable(z.number().int().min(0).max(99)),
});

// ── Vaccinations ────────────────────────────────────────────────────────────
export const COMMON_VACCINES = {
  dog: [
    'Rabies',
    'DHPP (Distemper combo)',
    'Bordetella (Kennel cough)',
    'Leptospirosis',
    'Lyme disease',
    'Canine influenza',
  ],
  cat: ['Rabies', 'FVRCP (Feline distemper combo)', 'FeLV (Feline leukemia)'],
} as const;

const vaccinationFields = {
  vaccineName: text(120).min(1, 'Please enter the vaccine name.'),
  administeredOn: pastDate,
  nextDueOn: clearable(isoDate),
  clinicContactId: optId,
  lotNumber: optText(80),
  notes: optText(2000),
  sourceDocumentId: optId,
  remind: z.boolean(),
  remindDaysBefore: z.number().int().min(0).max(90),
};
export const vaccinationCreateSchema = z
  .object({
    petId: z.uuid('Please choose a pet.'),
    ...vaccinationFields,
    remind: vaccinationFields.remind.default(true),
    remindDaysBefore: vaccinationFields.remindDaysBefore.default(14),
  })
  .refine((v) => !v.nextDueOn || v.nextDueOn > v.administeredOn, {
    path: ['nextDueOn'],
    message: 'The next due date must be after the date it was given.',
  });
export const vaccinationUpdateSchema = z.object(vaccinationFields).partial();

// ── Preventive care ─────────────────────────────────────────────────────────
export const CARE_TYPES = [
  'flea',
  'tick',
  'heartworm',
  'grooming',
  'dental',
  'checkup',
  'custom',
] as const;
export type CareType = (typeof CARE_TYPES)[number];
export const CARE_TYPE_LABEL: Record<CareType, string> = {
  flea: 'Flea prevention',
  tick: 'Tick prevention',
  heartworm: 'Heartworm prevention',
  grooming: 'Grooming',
  dental: 'Dental care',
  checkup: 'Routine vet checkup',
  custom: 'Other (your own)',
};
const preventiveFields = {
  careType: z.enum(CARE_TYPES, 'Please choose a type.'),
  title: text(120).min(1, 'Please add a name.'),
  productName: optText(120),
  recurrence: recurrenceSchema.nullable(),
  nextDueOn: isoDate,
  time,
  leadMinutes,
  notes: optText(2000),
  attachmentDocumentId: optId,
  active: z.boolean(),
};
export const preventiveCreateSchema = z.object({
  petId: z.uuid('Please choose a pet.'),
  ...preventiveFields,
  time: time.default('09:00'),
  leadMinutes: leadMinutes.default([0]),
  active: z.boolean().default(true),
});
export const preventiveUpdateSchema = z.object(preventiveFields).partial();

// ── Appointments & calendar events ──────────────────────────────────────────
export const APPOINTMENT_KINDS = ['vet', 'grooming', 'other'] as const;
export const APPOINTMENT_KIND_LABEL = {
  vet: 'Vet appointment',
  grooming: 'Grooming',
  other: 'Other appointment',
} as const;
export const APPOINTMENT_STATUSES = ['scheduled', 'completed', 'cancelled', 'missed'] as const;

const appointmentFields = {
  kind: z.enum(APPOINTMENT_KINDS),
  title: text(120).min(1, 'Please add a title.'),
  date: isoDate,
  startTime: time,
  durationMinutes: z
    .number()
    .int()
    .min(5)
    .max(24 * 60),
  providerContactId: optId,
  location: optText(300),
  reason: optText(1000),
  notes: optText(2000),
  leadMinutes,
};
export const appointmentCreateSchema = z.object({
  petId: z.uuid('Please choose a pet.'),
  ...appointmentFields,
  durationMinutes: appointmentFields.durationMinutes.default(60),
  leadMinutes: leadMinutes.default([1440, 120]),
});
export const appointmentUpdateSchema = z
  .object({ ...appointmentFields, status: z.enum(APPOINTMENT_STATUSES) })
  .partial();

export const EVENT_TYPES = ['custom', 'grooming', 'reminder'] as const;
export const EVENT_TYPE_LABEL = {
  custom: 'Event',
  grooming: 'Grooming',
  reminder: 'Reminder',
} as const;
const eventFields = {
  petId: z.uuid().nullish(),
  eventType: z.enum(EVENT_TYPES),
  title: text(120).min(1, 'Please add a title.'),
  description: optText(2000),
  date: isoDate,
  time: time.nullish(), // null = all day
  durationMinutes: z
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .nullish(),
  recurrence: recurrenceSchema.nullish(),
  leadMinutes,
};
export const calendarEventCreateSchema = z.object({
  ...eventFields,
  eventType: eventFields.eventType.default('custom'),
  leadMinutes: leadMinutes.default([0]),
});
export const EDIT_SCOPES = ['this', 'following', 'all'] as const;
export type EditScope = (typeof EDIT_SCOPES)[number];
export const calendarEventUpdateSchema = z
  .object(eventFields)
  .partial()
  .extend({
    scope: z.enum(EDIT_SCOPES).default('all'),
    /** Which occurrence (its original start, ISO) — needed for "this" and "following". */
    occurrence: z.iso.datetime({ offset: true }).nullish(),
  });
export const calendarEventCancelSchema = z.object({
  scope: z.enum(EDIT_SCOPES).default('all'),
  occurrence: z.iso.datetime({ offset: true }).nullish(),
});

export const CALENDAR_ITEM_KINDS = [
  'appointment',
  'medication',
  'vaccination',
  'preventive',
  'event',
  'refill',
  'task',
] as const;
export type CalendarItemKind = (typeof CALENDAR_ITEM_KINDS)[number];
export const CALENDAR_ITEM_LABEL: Record<CalendarItemKind, string> = {
  appointment: 'Appointments',
  medication: 'Medication doses',
  vaccination: 'Vaccinations due',
  preventive: 'Preventive care',
  event: 'Events & reminders',
  refill: 'Refills',
  task: 'Care tasks',
};
export const calendarQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
  petId: z.uuid().optional(),
  kinds: z
    .string()
    .optional()
    .transform((s) =>
      s
        ? s
            .split(',')
            .filter((k): k is CalendarItemKind =>
              (CALENDAR_ITEM_KINDS as readonly string[]).includes(k),
            )
        : undefined,
    ),
  status: z.enum(['open', 'done', 'all']).default('all'),
});

export const OCCURRENCE_STATUSES = [
  'scheduled',
  'notified',
  'acknowledged',
  'completed',
  'skipped',
  'unanswered',
  'cancelled',
] as const;
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number];

/** Plain words. "unanswered" deliberately never says "missed dose" or "not given". */
export const OCCURRENCE_STATUS_LABEL: Record<OccurrenceStatus, string> = {
  scheduled: 'Upcoming',
  notified: 'Due',
  acknowledged: 'Seen',
  completed: 'Done',
  skipped: 'Skipped',
  unanswered: 'Not logged',
  cancelled: 'Cancelled',
};
export const NOT_LOGGED_EXPLAINER =
  'Nobody logged this dose. That doesn’t mean it wasn’t given — it may have been given without being logged.';

export const occurrenceActionSchema = z.object({
  reminderId: z.uuid(),
  scheduledFor: z.iso.datetime({ offset: true }),
  action: z.enum(['complete', 'skip', 'snooze', 'reopen']),
  snoozeMinutes: z
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .optional(),
  note: optText(500),
});

export interface CalendarItemDto {
  /** Stable key: kind + id + start. */
  key: string;
  kind: CalendarItemKind;
  id: string; // source id (appointment / medication / event …)
  reminderId: string | null;
  occurrenceId: string | null;
  petId: string | null;
  petName: string | null;
  title: string;
  subtitle: string | null;
  start: string; // ISO instant
  end: string | null;
  allDay: boolean;
  /** Local start in the item's own zone. */
  localDate: string;
  localTime: string | null;
  timezone: string;
  status: OccurrenceStatus | 'scheduled' | 'completed' | 'cancelled' | 'missed' | 'overdue';
  recurring: boolean;
  canEdit: boolean;
  canComplete: boolean;
  /** Where to open the item when it isn't a calendar event of its own (insurance renewals, follow-ups). */
  link?: string | null;
}

// ── DTOs ────────────────────────────────────────────────────────────────────
export interface HealthRecordDto {
  id: string;
  petId: string;
  recordType: HealthRecordType;
  occurredOn: string;
  title: string;
  description: string | null;
  notes: string | null;
  providerContactId: string | null;
  providerName: string | null;
  provenance: Provenance;
  sourceDocumentId: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  revisions: number;
}

export interface TimelineEntryDto {
  key: string;
  source: 'record' | 'vaccination' | 'medication' | 'weight' | 'appointment';
  id: string;
  petId: string;
  petName: string;
  recordType: HealthRecordType;
  date: string;
  title: string;
  detail: string | null;
  provenance: Provenance;
  sourceDocumentId: string | null;
  createdBy: string | null;
  updatedAt: string;
}

export const timelineQuerySchema = z.object({
  petId: z.uuid().optional(),
  types: z
    .string()
    .optional()
    .transform((s) =>
      s
        ? s
            .split(',')
            .filter((t): t is HealthRecordType =>
              (HEALTH_RECORD_TYPES as readonly string[]).includes(t),
            )
        : undefined,
    ),
  provenance: z.enum(PROVENANCES).optional(),
  q: z.string().trim().max(200).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export interface ScheduleDto {
  id: string;
  reminderId: string;
  times: string[];
  rrule: string;
  startsOn: string;
  endsOn: string | null;
  timezone: string;
  leadMinutes: number[];
  remind: boolean;
  description: string;
}

export interface MedicationDto {
  id: string;
  petId: string;
  petName: string;
  name: string;
  dosageText: string;
  frequencyText: string;
  startDate: string | null;
  endDate: string | null;
  instructions: string | null;
  prescribingVetContactId: string | null;
  prescribingVetName: string | null;
  notes: string | null;
  prescriptionDocumentId: string | null;
  refillQuantity: string | null;
  refillsRemaining: number | null;
  refillDueOn: string | null;
  refillReminderDaysBefore: number | null;
  status: MedStatus;
  discontinuedAt: string | null;
  discontinuedReason: string | null;
  provenance: Provenance;
  sourceDocumentId: string | null;
  schedule: ScheduleDto | null;
  nextDose: string | null;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canLog: boolean;
}

export interface MedicationLogDto {
  id: string;
  status: 'given' | 'skipped';
  occurrenceId: string | null;
  scheduledFor: string | null;
  administeredAt: string;
  loggedBy: string | null;
  note: string | null;
  skipReason: string | null;
}

export interface AdherenceRowDto {
  /** Scheduled dose time, or the log time for unscheduled doses. */
  at: string;
  scheduled: boolean;
  reminder: OccurrenceStatus | null;
  delivery: string | null;
  log: MedicationLogDto | null;
}

export interface RefillDto {
  id: string;
  refilledOn: string;
  quantity: string | null;
  notes: string | null;
  createdBy: string | null;
}

export interface VaccinationDto {
  id: string;
  petId: string;
  petName: string;
  vaccineName: string;
  administeredOn: string;
  nextDueOn: string | null;
  nextDueProvenance: Provenance | null;
  clinicContactId: string | null;
  clinicName: string | null;
  lotNumber: string | null;
  notes: string | null;
  provenance: Provenance;
  sourceDocumentId: string | null;
  reminderId: string | null;
  dueStatus: 'none' | 'upcoming' | 'due_soon' | 'overdue';
  canEdit: boolean;
}

export interface PreventiveDto {
  id: string;
  petId: string;
  petName: string;
  careType: CareType;
  title: string;
  productName: string | null;
  rrule: string | null;
  recurrenceText: string;
  nextDueOn: string | null;
  time: string;
  lastCompletedOn: string | null;
  leadMinutes: number[];
  notes: string | null;
  attachmentDocumentId: string | null;
  active: boolean;
  reminderId: string | null;
  dueStatus: 'none' | 'upcoming' | 'due_soon' | 'overdue';
  history: {
    occurrenceId: string;
    scheduledFor: string;
    status: OccurrenceStatus;
    completedAt: string | null;
  }[];
  canEdit: boolean;
}

export interface AppointmentDto {
  id: string;
  petId: string;
  petName: string;
  kind: (typeof APPOINTMENT_KINDS)[number];
  title: string;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  localDate: string;
  localTime: string;
  providerContactId: string | null;
  providerName: string | null;
  location: string | null;
  reason: string | null;
  notes: string | null;
  status: (typeof APPOINTMENT_STATUSES)[number];
  leadMinutes: number[];
  canEdit: boolean;
}

export interface CalendarEventDto {
  id: string;
  petId: string | null;
  eventType: (typeof EVENT_TYPES)[number];
  title: string;
  description: string | null;
  date: string;
  time: string | null;
  durationMinutes: number | null;
  timezone: string;
  rrule: string | null;
  recurrenceText: string;
  leadMinutes: number[];
  status: 'scheduled' | 'completed' | 'cancelled';
  canEdit: boolean;
}

// ── Notifications ───────────────────────────────────────────────────────────
export const NOTIFICATION_CATEGORIES = [
  'medication',
  'appointment',
  'vaccination',
  'preventive_care',
  'caregiver_task',
  'missed_task',
  'household_invitation',
  'sitter_access',
  'money',
  'checklist',
  'document_processing',
  'account',
  'subscription',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export const NOTIFICATION_CATEGORY_LABEL: Record<NotificationCategory, string> = {
  medication: 'Medication reminders',
  appointment: 'Appointment reminders',
  vaccination: 'Vaccination reminders',
  preventive_care: 'Preventive care reminders',
  caregiver_task: 'Care task reminders',
  missed_task: 'Missed task alerts',
  household_invitation: 'Household invitations',
  sitter_access: 'Sitter access',
  money: 'Insurance renewals and assistance follow-ups',
  checklist: 'Checklist reminders',
  document_processing: 'Document reading updates',
  account: 'Important account alerts',
  subscription: 'Subscription alerts',
};
/** Categories with something to deliver today; the rest appear as their features ship. */
export const ACTIVE_CATEGORIES: NotificationCategory[] = [
  'medication',
  'appointment',
  'vaccination',
  'preventive_care',
  'caregiver_task',
  'missed_task',
  'household_invitation',
  'sitter_access',
  'money',
  'checklist',
  'document_processing',
  'account',
];
export const CHANNELS = ['push', 'email', 'in_app'] as const;
export type Channel = (typeof CHANNELS)[number];

export type ChannelPrefs = Record<NotificationCategory, { push: boolean; email: boolean }>;
export const DEFAULT_CHANNEL_PREFS: ChannelPrefs = {
  medication: { push: true, email: false },
  appointment: { push: true, email: true },
  vaccination: { push: true, email: true },
  preventive_care: { push: true, email: false },
  caregiver_task: { push: true, email: false },
  missed_task: { push: true, email: false },
  household_invitation: { push: true, email: true },
  sitter_access: { push: true, email: true },
  money: { push: true, email: true },
  checklist: { push: true, email: false },
  document_processing: { push: true, email: false },
  account: { push: true, email: true },
  subscription: { push: true, email: true },
};

export interface NotificationPrefsDto {
  channels: ChannelPrefs;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  quietHoursBypass: NotificationCategory[];
  missedFollowupMinutes: number;
  timezone: string;
  emailConfigured: boolean;
  pushConfigured: boolean;
}

export const notificationPrefsSchema = z
  .object({
    channels: z
      .partialRecord(
        z.enum(NOTIFICATION_CATEGORIES),
        z.object({ push: z.boolean(), email: z.boolean() }),
      )
      .optional(),
    quietHoursStart: time.nullish(),
    quietHoursEnd: time.nullish(),
    quietHoursBypass: z.array(z.enum(NOTIFICATION_CATEGORIES)).max(11).optional(),
    missedFollowupMinutes: z
      .number()
      .int()
      .min(15)
      .max(24 * 60)
      .optional(),
  })
  .refine((v) => (v.quietHoursStart == null) === (v.quietHoursEnd == null), {
    path: ['quietHoursEnd'],
    message: 'Set both a start and an end for quiet hours, or neither.',
  });

export interface NotificationDto {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  deepLink: string | null;
  occurrenceId: string | null;
  /** For reminder alerts: enough to act on it right from the notification. */
  occurrence: {
    reminderId: string;
    scheduledFor: string;
    status: OccurrenceStatus;
    sourceType: string;
    canComplete: boolean;
  } | null;
  readAt: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface PushDeviceDto {
  id: string;
  platform: 'ios' | 'android';
  deviceName: string | null;
  lastSeenAt: string;
  active: boolean;
}

export interface CalendarFeedDto {
  id: string;
  householdId: string;
  createdAt: string;
  lastAccessedAt: string | null;
  /** Only returned once, right after creating the link. */
  url?: string;
}

export const notificationMarkSchema = z
  .object({
    ids: z.array(z.uuid()).max(200).optional(),
    all: z.boolean().optional(),
    action: z.enum(['read', 'unread', 'archive', 'unarchive']),
  })
  .refine((v) => v.all || (v.ids && v.ids.length > 0), {
    message: 'Choose at least one notification.',
  });

export const pushTokenRemoveSchema = z
  .object({ token: z.string().max(250).optional(), id: z.uuid().optional() })
  .refine((v) => v.token || v.id, { message: 'Say which device to remove.' });

export const calendarFeedCreateSchema = z.object({ householdId: z.uuid() });

export const medicationStatusSchema = z.union([
  discontinueSchema,
  z.object({ status: z.literal('active') }),
]);

export const readyAddSchema = z.object({ fields: z.record(z.string(), z.unknown()).default({}) });

export const notificationListSchema = z.object({
  filter: z.enum(['all', 'unread', 'archived']).default('all'),
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const pushTokenSchema = z.object({
  token: z
    .string()
    .regex(
      /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$/,
      'Not a valid push token.',
    ),
  platform: z.enum(['ios', 'android']),
  deviceName: z.string().trim().max(120).nullish(),
  appVersion: z.string().trim().max(40).nullish(),
});

/** "1 day before", "2 hours before", "At the time". */
export function describeLead(min: number): string {
  if (min === 0) return 'At the time';
  if (min % 1440 === 0) return `${min / 1440} day${min === 1440 ? '' : 's'} before`;
  if (min % 60 === 0) return `${min / 60} hour${min === 60 ? '' : 's'} before`;
  return `${min} minutes before`;
}

export function dueStatus(
  nextDue: string | null,
  today: string,
  soonDays = 14,
): 'none' | 'upcoming' | 'due_soon' | 'overdue' {
  if (!nextDue) return 'none';
  if (nextDue < today) return 'overdue';
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + soonDays);
  return nextDue <= soon.toISOString().slice(0, 10) ? 'due_soon' : 'upcoming';
}
