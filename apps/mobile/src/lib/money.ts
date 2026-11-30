import {
  PLANS,
  type AdminProgramDto,
  type ApplicationDto,
  type AssistanceSearchResultDto,
  type BillAnalysisDto,
  type BillRescueOverviewDto,
  type ClaimDto,
  type ComparisonDto,
  type CostCaseDto,
  type EstimateDto,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type ForecastDto,
  type ForecastSuggestionDto,
  type MeResponse,
  type MoneyReadyItemDto,
  type PetDto,
  type PolicyDto,
  type QuestionListDto,
  type WalletSummaryDto,
} from '@pawpilot/shared';
import { api } from './api';

const data = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
const qs = (o: Record<string, string | number | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o))
    if (v !== null && v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export interface ExpenseList {
  data: ExpenseDto[];
  total: number;
  actualCents: number;
  estimatedCents: number;
}
export interface ClaimCandidate {
  documentId: string;
  title: string;
  documentType: string | null;
  documentDate: string | null;
  mimeType: string;
  pageCount: number | null;
  suggestedRole: 'invoice' | 'medical_record' | 'prescription' | 'other';
  inPack: boolean;
}
export interface BillDocCandidate {
  documentId: string;
  title: string;
  docKind: 'estimate' | 'final_invoice';
  documentDate: string | null;
  petId: string;
  petName: string;
  lineCount: number;
}

/** Pet Wallet, insurance, forecast and Vet Bill Rescue — the same API the website uses. */
export const moneyApi = {
  // Wallet
  summary: (q: { from?: string; to?: string; petId?: string } = {}) =>
    api<WalletSummaryDto>(`/wallet/summary${qs(q)}`),
  ready: () => data(api<{ data: MoneyReadyItemDto[] }>('/wallet/ready')),
  dismissReady: (documentId: string, kind: string) =>
    api('/wallet/ready', { body: { documentId, kind } }),
  categories: () => data(api<{ data: ExpenseCategoryDto[] }>('/expense-categories')),
  addCategory: (name: string) => api<ExpenseCategoryDto>('/expense-categories', { body: { name } }),
  expenses: (q: Record<string, string | number | undefined>) =>
    api<ExpenseList>(`/expenses${qs(q)}`),
  expense: (id: string) => api<ExpenseDto>(`/expenses/${id}`),
  saveExpense: (body: unknown, id?: string) =>
    id
      ? api<ExpenseDto>(`/expenses/${id}`, { method: 'PATCH', body })
      : api<ExpenseDto>('/expenses', { body }),
  deleteExpense: (id: string) => api(`/expenses/${id}`, { method: 'DELETE' }),
  // Insurance
  policies: () => data(api<{ data: PolicyDto[] }>('/insurance/policies')),
  savePolicy: (body: unknown, id?: string) =>
    id
      ? api<PolicyDto>(`/insurance/policies/${id}`, { method: 'PATCH', body })
      : api<PolicyDto>('/insurance/policies', { body }),
  deletePolicy: (id: string) => api(`/insurance/policies/${id}`, { method: 'DELETE' }),
  claims: () => data(api<{ data: ClaimDto[] }>('/insurance/claims')),
  claim: (id: string) => api<ClaimDto>(`/insurance/claims/${id}`),
  saveClaim: (body: unknown, id?: string) =>
    id
      ? api<ClaimDto>(`/insurance/claims/${id}`, { method: 'PATCH', body })
      : api<ClaimDto>('/insurance/claims', { body }),
  deleteClaim: (id: string) => api(`/insurance/claims/${id}`, { method: 'DELETE' }),
  claimCandidates: (id: string) =>
    data(api<{ data: ClaimCandidate[] }>(`/insurance/claims/${id}/documents`)),
  setClaimDocuments: (id: string, body: unknown) =>
    api<ClaimDto>(`/insurance/claims/${id}/documents`, { method: 'PUT', body }),
  // Forecast
  forecasts: () => data(api<{ data: ForecastDto[] }>('/forecasts')),
  createForecast: (body: unknown) => api<ForecastDto>('/forecasts', { body }),
  updateForecast: (id: string, body: unknown) =>
    api<ForecastDto>(`/forecasts/${id}`, { method: 'PATCH', body }),
  deleteForecast: (id: string) => api(`/forecasts/${id}`, { method: 'DELETE' }),
  suggestions: (id: string) =>
    data(api<{ data: ForecastSuggestionDto[] }>(`/forecasts/${id}/suggestions`)),
  addForecastItem: (id: string, body: unknown) =>
    api<ForecastDto>(`/forecasts/${id}/items`, { body }),
  deleteForecastItem: (itemId: string) =>
    api<ForecastDto>(`/forecast-items/${itemId}`, { method: 'DELETE' }),
  // Vet Bill Rescue
  overview: () => api<BillRescueOverviewDto>('/vet-bills/overview'),
  billDocuments: () => data(api<{ data: BillDocCandidate[] }>('/vet-bills/documents')),
  estimate: (id: string) => api<EstimateDto>(`/vet-estimates/${id}`),
  createEstimate: (body: unknown) => api<EstimateDto>('/vet-estimates', { body }),
  updateEstimate: (id: string, body: unknown) =>
    api<EstimateDto>(`/vet-estimates/${id}`, { method: 'PATCH', body }),
  deleteEstimate: (id: string) => api(`/vet-estimates/${id}`, { method: 'DELETE' }),
  analysis: (id: string) =>
    api<{ data: BillAnalysisDto | null }>(`/vet-estimates/${id}/analysis`).then((r) => r.data),
  analyze: (id: string, useAi: boolean) =>
    api<BillAnalysisDto>(`/vet-estimates/${id}/analysis`, { body: { useAi } }),
  estimateQuestions: (id: string) => api<QuestionListDto>(`/vet-estimates/${id}/questions`),
  comparisonQuestions: (id: string) =>
    api<QuestionListDto>(`/estimate-comparisons/${id}/questions`),
  saveQuestions: (listId: string, questions: unknown) =>
    api<QuestionListDto>(`/question-lists/${listId}`, { method: 'PUT', body: { questions } }),
  comparison: (id: string) => api<ComparisonDto>(`/estimate-comparisons/${id}`),
  createComparison: (body: unknown) => api<ComparisonDto>('/estimate-comparisons', { body }),
  deleteComparison: (id: string) => api(`/estimate-comparisons/${id}`, { method: 'DELETE' }),
  saveCase: (body: unknown, id?: string) =>
    id
      ? api<CostCaseDto>(`/cost-cases/${id}`, { method: 'PATCH', body })
      : api<CostCaseDto>('/cost-cases', { body }),
  deleteCase: (id: string) => api(`/cost-cases/${id}`, { method: 'DELETE' }),
  // Assistance
  search: (q: { zip: string; species?: string; radiusMiles?: number; q?: string }) =>
    api<AssistanceSearchResultDto>(`/assistance/search${qs(q)}`),
  report: (programId: string, body: unknown) =>
    api(`/assistance/programs/${programId}/report`, { body }),
  applications: () => data(api<{ data: ApplicationDto[] }>('/assistance/applications')),
  application: (id: string) => api<ApplicationDto>(`/assistance/applications/${id}`),
  createApplication: (body: unknown) => api<ApplicationDto>('/assistance/applications', { body }),
  updateApplication: (id: string, body: unknown) =>
    api<ApplicationDto>(`/assistance/applications/${id}`, { method: 'PATCH', body }),
  deleteApplication: (id: string) => api(`/assistance/applications/${id}`, { method: 'DELETE' }),
  setApplicationDocuments: (id: string, documents: unknown) =>
    api<ApplicationDto>(`/assistance/applications/${id}/documents`, {
      method: 'PUT',
      body: { documents },
    }),
  adminPrograms: () => data(api<{ data: AdminProgramDto[] }>('/admin/assistance/programs')),
};

/** Who can do what with money in this household (mirrors the website's page logic). */
export function moneyAccess(me: MeResponse, pets: PetDto[]) {
  const household = me.households[0]!;
  const owner = household.role === 'owner';
  const features = PLANS[household.plan].features;
  const walletPets = pets
    .filter((p) => !p.archivedAt && (owner || p.permissions.viewExpenses))
    .map((p) => ({ id: p.id, name: p.name, canManage: owner || p.permissions.manageExpenses }));
  const canManageAny = walletPets.some((p) => p.canManage);
  return {
    household,
    owner,
    features,
    walletPets,
    managePets: walletPets.filter((p) => p.canManage),
    canSeeMoney: owner || walletPets.length > 0,
    canManageAny,
    canShared: owner || (household.role === 'family' && canManageAny),
    insurancePets: pets
      .filter((p) => !p.archivedAt && (owner || p.permissions.viewInsurance))
      .map((p) => ({ id: p.id, name: p.name, canManage: owner || p.permissions.manageExpenses })),
  };
}

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
