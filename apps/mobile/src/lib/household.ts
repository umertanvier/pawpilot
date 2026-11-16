import type {
  ActivityEntryDto,
  CareTaskDto,
  HandoverReportDto,
  InvitationDto,
  InvitationPreviewDto,
  MemberDto,
  ResponsibilityMatrixDto,
  ShareLinkDto,
  SitterAccessDto,
  SitterInstructionsDto,
  TaskCompletionDto,
} from '@pawpilot/shared';
import { api } from './api';
import { uploadPhoto } from './pets';

const data = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

/** What the sitter screen needs (same shape the website uses). */
export type SitterOverview = {
  access: SitterAccessDto;
  householdName: string;
  instructions: SitterInstructionsDto;
  pets: {
    id: string;
    name: string;
    species: string;
    photoVersion: string | null;
    allergies: string[];
    medicalConditions: string[];
    specialCareNotes: string | null;
  }[];
  medications: {
    petName: string;
    name: string;
    dosageText: string;
    frequencyText: string;
    schedule: string | null;
    instructions: string | null;
  }[];
  todayTasks: CareTaskDto[];
  emergencyContacts: {
    id: string;
    name: string;
    organization: string | null;
    phone: string | null;
    afterHoursPhone: string | null;
    address: string | null;
  }[];
  vetContacts: {
    id: string;
    name: string;
    organization: string | null;
    phone: string | null;
    afterHoursPhone: string | null;
    address: string | null;
  }[];
  owner: { name: string; contact: string | null };
  today: string;
};

export type PendingInvitation = {
  id: string;
  householdName: string;
  inviterName: string | null;
  role: 'family' | 'caregiver' | 'sitter';
  expiresAt: string;
};

export type HandoverContent = {
  title: string;
  householdName: string;
  validFrom: string | null;
  validUntil: string | null;
  generatedAt: string;
  sections: { key: string; label: string; text: string | null; items: string[] }[];
};

/** Household, invitations, care tasks, Sitter Mode, handover and activity calls. */
export const householdApi = {
  members: (h: string) => data(api<{ data: MemberDto[] }>(`/households/${h}/members`)),
  changeRole: (h: string, m: string, role: 'family' | 'caregiver') =>
    api<MemberDto>(`/households/${h}/members/${m}`, { method: 'PATCH', body: { role } }),
  setPermissions: (h: string, m: string, pets: unknown[]) =>
    api<MemberDto>(`/households/${h}/members/${m}/permissions`, { method: 'PUT', body: { pets } }),
  removeMember: (h: string, m: string) =>
    api(`/households/${h}/members/${m}`, { method: 'DELETE' }),
  transferOwnership: (h: string, memberId: string) =>
    api(`/households/${h}/transfer-ownership`, { body: { memberId } }),

  invitations: (h: string) => data(api<{ data: InvitationDto[] }>(`/households/${h}/invitations`)),
  invite: (h: string, body: unknown) =>
    api<InvitationDto>(`/households/${h}/invitations`, { body }),
  resend: (h: string, i: string) =>
    api<InvitationDto>(`/households/${h}/invitations/${i}`, { body: {} }),
  revokeInvitation: (h: string, i: string) =>
    api(`/households/${h}/invitations/${i}`, { method: 'DELETE' }),
  preview: (token: string) =>
    api<InvitationPreviewDto>(`/invitations/preview?token=${encodeURIComponent(token)}`),
  accept: (body: { token?: string; invitationId?: string }) =>
    api<{ householdId: string; role: string }>('/invitations/accept', { body }),
  decline: (body: { token?: string; invitationId?: string }) =>
    api('/invitations/decline', { body }),
  mine: () => data(api<{ data: PendingInvitation[] }>('/invitations/mine')),

  tasks: (q: {
    householdId: string;
    petId?: string;
    mine?: boolean;
    includeInactive?: boolean;
  }) => {
    const p = new URLSearchParams({ householdId: q.householdId });
    if (q.petId) p.set('petId', q.petId);
    if (q.mine) p.set('mine', 'true');
    if (q.includeInactive) p.set('includeInactive', 'true');
    return data(api<{ data: CareTaskDto[] }>(`/care-tasks?${p}`));
  },
  task: (id: string) => api<CareTaskDto>(`/care-tasks/${id}`),
  createTask: (body: unknown) => api<CareTaskDto>('/care-tasks', { body }),
  updateTask: (id: string, body: unknown) =>
    api<CareTaskDto>(`/care-tasks/${id}`, { method: 'PATCH', body }),
  deleteTask: (id: string) => api(`/care-tasks/${id}`, { method: 'DELETE' }),
  complete: (
    id: string,
    body: { status: 'completed' | 'skipped'; scheduledFor?: string | null; note?: string | null },
  ) => api<TaskCompletionDto>(`/care-tasks/${id}/completions`, { body }),
  undo: (completionId: string) => api(`/task-completions/${completionId}`, { method: 'DELETE' }),
  uploadCompletionPhoto: (completionId: string, uri: string, w: number, h: number) =>
    uploadPhoto<{ ok: true }>(`/api/v1/task-completions/${completionId}/photo`, uri, w, h),
  matrix: (h: string) => api<ResponsibilityMatrixDto>(`/households/${h}/matrix`),

  sitterAccess: (h: string) =>
    data(api<{ data: SitterAccessDto[] }>(`/households/${h}/sitter-access`)),
  createSitterAccess: (h: string, body: unknown) =>
    api<SitterAccessDto>(`/households/${h}/sitter-access`, { body }),
  updateSitterAccess: (id: string, body: unknown) =>
    api<SitterAccessDto>(`/sitter-access/${id}`, { method: 'PATCH', body }),
  revokeSitterAccess: (id: string) => api(`/sitter-access/${id}`, { method: 'DELETE' }),
  instructions: (id: string) => api<SitterInstructionsDto>(`/sitter-access/${id}/instructions`),
  saveInstructions: (id: string, body: unknown) =>
    api<SitterInstructionsDto>(`/sitter-access/${id}/instructions`, { method: 'PUT', body }),
  sitterOverview: () => data(api<{ data: SitterOverview | null }>('/sitter/overview')),

  reports: (h: string) =>
    data(api<{ data: HandoverReportDto[] }>(`/handover-reports?householdId=${h}`)),
  report: (id: string) => api<HandoverReportDto>(`/handover-reports/${id}`),
  createReport: (body: unknown) => api<HandoverReportDto>('/handover-reports', { body }),
  updateReport: (id: string, body: unknown) =>
    api<HandoverReportDto>(`/handover-reports/${id}`, { method: 'PATCH', body }),
  deleteReport: (id: string) => api(`/handover-reports/${id}`, { method: 'DELETE' }),
  content: (id: string) => api<HandoverContent>(`/handover-reports/${id}/content`),
  share: (id: string, body: unknown) =>
    api<ShareLinkDto>(`/handover-reports/${id}/share`, { body }),
  revokeShare: (id: string) => api(`/share-links/${id}`, { method: 'DELETE' }),

  activity: (h: string, q: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
    const s = p.toString();
    return api<{ items: ActivityEntryDto[]; nextBefore: string | null }>(
      `/households/${h}/activity${s ? `?${s}` : ''}`,
    );
  },
};
