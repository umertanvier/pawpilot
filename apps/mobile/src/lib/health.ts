import type {
  AdherenceRowDto,
  AppointmentDto,
  CalendarEventDto,
  CalendarFeedDto,
  CalendarItemDto,
  HealthRecordDto,
  MedicationDto,
  MedicationLogDto,
  NotificationDto,
  NotificationPrefsDto,
  PreventiveDto,
  PushDeviceDto,
  RefillDto,
  TimelineEntryDto,
  VaccinationDto,
} from '@pawpilot/shared';
import { api } from './api';

export type ReadyItem = {
  id: string;
  kind: 'medication' | 'vaccination' | 'treatment' | 'follow_up' | 'lab_result' | 'condition';
  petId: string;
  petName: string;
  documentId: string | null;
  documentTitle: string | null;
  documentDate: string | null;
  suggestion: Record<string, string | number | null>;
};

export type Revision = {
  id: string;
  changedAt: string;
  changedBy: string | null;
  changes: Record<string, { from: unknown; to: unknown }>;
};

const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o))
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};
const data = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

/** Health, medications, calendar and notification API calls (same API as the website). */
export const healthApi = {
  timeline: (q: { petId: string; types?: string; provenance?: string; q?: string }) =>
    data(api<{ data: TimelineEntryDto[] }>(`/timeline${qs(q)}`)),
  record: (id: string) => api<HealthRecordDto & { canEdit: boolean }>(`/health-records/${id}`),
  revisions: (id: string) => data(api<{ data: Revision[] }>(`/health-records/${id}/revisions`)),
  saveRecord: (body: unknown, id?: string) =>
    id
      ? api<HealthRecordDto>(`/health-records/${id}`, { method: 'PATCH', body })
      : api<HealthRecordDto>('/health-records', { body }),
  deleteRecord: (id: string) => api(`/health-records/${id}`, { method: 'DELETE' }),

  medications: (petId: string) =>
    data(api<{ data: MedicationDto[] }>(`/medications${qs({ petId })}`)),
  medication: (id: string) => api<MedicationDto>(`/medications/${id}`),
  saveMedication: (body: unknown, id?: string) =>
    id
      ? api<MedicationDto>(`/medications/${id}`, { method: 'PATCH', body })
      : api<MedicationDto>('/medications', { body }),
  setMedicationStatus: (id: string, body: unknown) =>
    api<MedicationDto>(`/medications/${id}/status`, { body }),
  deleteMedication: (id: string) => api(`/medications/${id}`, { method: 'DELETE' }),
  logDose: (id: string, body: unknown) =>
    api<MedicationLogDto>(`/medications/${id}/logs`, { body }),
  deleteLog: (logId: string) => api(`/medication-logs/${logId}`, { method: 'DELETE' }),
  refills: (id: string) => data(api<{ data: RefillDto[] }>(`/medications/${id}/refills`)),
  addRefill: (id: string, body: unknown) =>
    api<MedicationDto>(`/medications/${id}/refills`, { body }),
  adherence: (id: string, from: string, to: string) =>
    data(api<{ data: AdherenceRowDto[] }>(`/medications/${id}/adherence${qs({ from, to })}`)),

  vaccinations: (petId: string) =>
    data(api<{ data: VaccinationDto[] }>(`/vaccinations${qs({ petId })}`)),
  vaccination: (id: string) => api<VaccinationDto>(`/vaccinations/${id}`),
  saveVaccination: (body: unknown, id?: string) =>
    id
      ? api<VaccinationDto>(`/vaccinations/${id}`, { method: 'PATCH', body })
      : api<VaccinationDto>('/vaccinations', { body }),
  deleteVaccination: (id: string) => api(`/vaccinations/${id}`, { method: 'DELETE' }),

  preventive: (petId: string) =>
    data(api<{ data: PreventiveDto[] }>(`/preventive-care${qs({ petId })}`)),
  preventiveOne: (id: string) => api<PreventiveDto>(`/preventive-care/${id}`),
  savePreventive: (body: unknown, id?: string) =>
    id
      ? api<PreventiveDto>(`/preventive-care/${id}`, { method: 'PATCH', body })
      : api<PreventiveDto>('/preventive-care', { body }),
  deletePreventive: (id: string) => api(`/preventive-care/${id}`, { method: 'DELETE' }),

  appointment: (id: string) => api<AppointmentDto>(`/appointments/${id}`),
  saveAppointment: (body: unknown, id?: string) =>
    id
      ? api<AppointmentDto>(`/appointments/${id}`, { method: 'PATCH', body })
      : api<AppointmentDto>('/appointments', { body }),
  deleteAppointment: (id: string) => api(`/appointments/${id}`, { method: 'DELETE' }),

  calendar: (q: { from: string; to: string; petId?: string; kinds?: string; status?: string }) =>
    data(api<{ data: CalendarItemDto[] }>(`/calendar${qs(q)}`)),
  event: (id: string) => api<CalendarEventDto>(`/calendar/events/${id}`),
  saveEvent: (body: unknown, id?: string) =>
    id
      ? api<CalendarEventDto>(`/calendar/events/${id}`, { method: 'PATCH', body })
      : api<CalendarEventDto>('/calendar/events', { body }),
  cancelEvent: (id: string, body: unknown) => api(`/calendar/events/${id}/cancel`, { body }),
  deleteEvent: (id: string) => api(`/calendar/events/${id}`, { method: 'DELETE' }),

  act: (body: {
    reminderId: string;
    scheduledFor: string;
    action: 'complete' | 'skip' | 'snooze' | 'reopen';
    snoozeMinutes?: number;
    note?: string | null;
  }) => api<{ occurrenceId: string; status: string }>('/occurrences/act', { body }),

  ready: (petId?: string) => data(api<{ data: ReadyItem[] }>(`/ready-to-add${qs({ petId })}`)),
  addReady: (id: string, fields: Record<string, unknown>) =>
    api<{ table: string; id: string }>(`/ready-to-add/${id}`, { body: { fields } }),
  dismissReady: (id: string) => api(`/ready-to-add/${id}`, { method: 'DELETE' }),

  notifications: (filter: 'all' | 'unread' | 'archived', before?: string) =>
    api<{ items: NotificationDto[]; unread: number; nextBefore: string | null }>(
      `/notifications${qs({ filter, before })}`,
    ),
  unread: () => api<{ unread: number }>('/notifications/unread').then((r) => r.unread),
  mark: (body: {
    ids?: string[];
    all?: boolean;
    action: 'read' | 'unread' | 'archive' | 'unarchive';
  }) => api<{ updated: number }>('/notifications/mark', { body }),
  prefs: () => api<NotificationPrefsDto>('/notifications/preferences'),
  savePrefs: (body: unknown) =>
    api<NotificationPrefsDto>('/notifications/preferences', { method: 'PATCH', body }),
  devices: () => data(api<{ data: PushDeviceDto[] }>('/push-tokens')),
  registerPush: (body: {
    token: string;
    platform: 'ios' | 'android';
    deviceName?: string | null;
    appVersion?: string | null;
  }) => api<PushDeviceDto>('/push-tokens', { body }),
  removeDevice: (body: { id?: string; token?: string }) =>
    api('/push-tokens', { method: 'DELETE', body }),
  feeds: () => data(api<{ data: CalendarFeedDto[] }>('/calendar/feeds')),
  createFeed: (householdId: string) =>
    api<CalendarFeedDto>('/calendar/feeds', { body: { householdId } }),
  revokeFeed: (id: string) => api(`/calendar/feeds/${id}`, { method: 'DELETE' }),
};

/** Download an export (CSV or PDF) from the API and open the share sheet. */
export async function shareExport(path: string, fileName: string, title: string): Promise<void> {
  const { Directory, File, Paths } = await import('expo-file-system');
  const Sharing = await import('expo-sharing');
  const { env } = await import('./env');
  const { supabase } = await import('./supabase');
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, fileName);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(`${env.apiBaseUrl}/api/v1${path}`, target, {
    headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` },
  });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { dialogTitle: title });
}
