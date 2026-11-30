'use client';
import { Download, FileStack, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  CLAIM_DOC_ROLES,
  CLAIM_DOC_ROLE_LABEL,
  CLAIM_PACK_NOTICE,
  CLAIM_STATUSES,
  CLAIM_STATUS_LABEL,
  DEDUCTIBLE_TYPES,
  DEDUCTIBLE_TYPE_LABEL,
  INSURANCE_NOTICE,
  PREMIUM_INTERVALS,
  PREMIUM_INTERVAL_LABEL,
  centsToInput,
  claimChecklist,
  formatMoney,
  parseMoneyToCents,
  type ClaimDocRole,
  type ClaimDto,
  type ClaimStatus,
  type MoneyReadyItemDto,
  type PolicyDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { longDate, shortDate } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { Fact, MoneyField, PlanGate, SourceTag } from './bits';
import type { WalletPet } from './expense-form';

const money = (s: string) => (s.trim() ? parseMoneyToCents(s) : null);

export function InsurancePanel({
  policies,
  claims,
  pets,
  insuranceAllowed,
  claimPackAllowed,
  readyInsurance,
}: {
  policies: PolicyDto[];
  claims: ClaimDto[];
  pets: WalletPet[];
  insuranceAllowed: boolean;
  claimPackAllowed: boolean;
  readyInsurance: MoneyReadyItemDto[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [notice, setNotice] = useState<string | null>(null);
  const [policyDialog, setPolicyDialog] = useState<{
    policy: PolicyDto | null;
    fromDoc?: MoneyReadyItemDto;
  } | null>(() => {
    const item = readyInsurance.find((r) => r.documentId === sp.get('fromDoc'));
    return item ? { policy: null, fromDoc: item } : null;
  });
  const [claimDialog, setClaimDialog] = useState<ClaimDto | 'new' | null>(
    () => claims.find((c) => c.id === sp.get('claim')) ?? null,
  );
  const [deleting, setDeleting] = useState<{
    kind: 'policy' | 'claim';
    id: string;
    name: string;
  } | null>(null);
  const [delPending, setDelPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const highlighted = sp.get('policy');
  const canManage = pets.some((p) => p.canManage);

  useEffect(() => {
    if (highlighted)
      document.getElementById(`policy-${highlighted}`)?.scrollIntoView({ block: 'center' });
  }, [highlighted]);

  const refresh = (msg: string) => {
    setNotice(msg);
    router.refresh();
  };
  const clearQuery = () => {
    if (sp.size) router.replace(pathname, { scroll: false });
  };

  async function confirmDelete() {
    if (!deleting) return;
    setDelPending(true);
    try {
      await apiFetch(
        `/insurance/${deleting.kind === 'policy' ? 'policies' : 'claims'}/${deleting.id}`,
        { method: 'DELETE' },
      );
      setDeleting(null);
      refresh(deleting.kind === 'policy' ? 'Policy deleted.' : 'Claim deleted.');
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t delete it.');
    } finally {
      setDelPending(false);
    }
  }

  if (!insuranceAllowed)
    return (
      <PlanGate title="Insurance and Claim Pack are part of the Family plan">
        Keep each pet’s policy details, get a reminder before it renews, track claims and build a
        tidy claim pack PDF from your documents.
      </PlanGate>
    );

  const year = new Date().getFullYear();
  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <p className="max-w-[70ch] text-[15px] text-muted">{INSURANCE_NOTICE}</p>

      <Card>
        <CardHeader
          title="Policies"
          action={
            canManage && (
              <Button
                size="sm"
                onClick={() => setPolicyDialog({ policy: null })}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Add policy
              </Button>
            )
          }
        />
        {readyInsurance.length > 0 && canManage && (
          <div className="mb-4">
            <Alert tone="info" title="Insurance details found in your documents">
              <ul className="mt-1 flex flex-col gap-1">
                {readyInsurance.map((r) => (
                  <li key={r.documentId}>
                    {r.documentTitle} ({r.petName}){' '}
                    <button
                      type="button"
                      className="font-semibold underline"
                      onClick={() => setPolicyDialog({ policy: null, fromDoc: r })}
                    >
                      Review and add
                    </button>
                  </li>
                ))}
              </ul>
            </Alert>
          </div>
        )}
        {policies.length === 0 ? (
          <EmptyState icon={<ShieldCheck className="size-5" aria-hidden />} title="No policies yet">
            Add your pet’s insurance so the details are handy when you need them, and get a reminder
            before it renews.
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-4">
            {policies.map((p) => (
              <li
                key={p.id}
                id={`policy-${p.id}`}
                className={`rounded-lg border p-4 ${highlighted === p.id ? 'border-primary ring-2 ring-primary/30' : 'border-line'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      {p.insurerName}
                      {p.planName ? ` · ${p.planName}` : ''}
                    </h3>
                    <p className="text-sm text-muted">
                      {p.petName}
                      {p.policyNumber ? ` · Policy ${p.policyNumber}` : ''}
                      {p.status === 'ended' ? ' · Ended' : ''}
                    </p>
                  </div>
                  {p.canEdit && (
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setPolicyDialog({ policy: p })}
                        icon={<Pencil className="size-4" aria-hidden />}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDeleting({ kind: 'policy', id: p.id, name: p.insurerName })
                        }
                        icon={<Trash2 className="size-4" aria-hidden />}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </div>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Fact label="Premium">
                    {p.premiumCents != null
                      ? `${formatMoney(p.premiumCents)} ${p.premiumInterval ? PREMIUM_INTERVAL_LABEL[p.premiumInterval] : ''}`
                      : 'Not entered'}
                  </Fact>
                  <Fact label="Deductible">
                    {p.deductibleCents != null
                      ? `${formatMoney(p.deductibleCents)}${p.deductibleType ? ` · ${DEDUCTIBLE_TYPE_LABEL[p.deductibleType]}` : ''}`
                      : 'Not entered'}
                  </Fact>
                  <Fact label="Reimbursement rate">
                    {p.reimbursementRatePct != null ? `${p.reimbursementRatePct}%` : 'Not entered'}
                  </Fact>
                  <Fact label="Renews">
                    {p.renewalDate ? shortDate(p.renewalDate, year) : 'Not entered'}
                    {p.renewalDate && (
                      <span className="block text-sm font-normal text-muted">
                        {p.remindRenewal
                          ? `Reminder ${p.renewalLeadDays} days before`
                          : 'No reminder'}
                      </span>
                    )}
                  </Fact>
                  {p.annualLimitCents != null && (
                    <Fact label="Annual limit">{formatMoney(p.annualLimitCents)}</Fact>
                  )}
                  {p.startDate && <Fact label="Started">{shortDate(p.startDate, year)}</Fact>}
                </dl>
                {(p.coverageDetails || p.reimbursementInfo || p.notes) && (
                  <div className="mt-3 flex flex-col gap-2 text-[15px]">
                    {p.coverageDetails && (
                      <p>
                        <span className="font-semibold">Coverage (as you entered it): </span>
                        {p.coverageDetails}
                      </p>
                    )}
                    {p.reimbursementInfo && (
                      <p>
                        <span className="font-semibold">How to get reimbursed: </span>
                        {p.reimbursementInfo}
                      </p>
                    )}
                    {p.notes && <p className="text-muted">{p.notes}</p>}
                  </div>
                )}
                {p.documents.length > 0 && (
                  <p className="mt-3 text-sm">
                    Documents:{' '}
                    {p.documents.map((d, i) => (
                      <span key={d.id}>
                        {i > 0 && ', '}
                        <Link
                          href={`/inbox/${d.id}`}
                          className="font-semibold text-primary-strong underline"
                        >
                          {d.title}
                        </Link>
                      </span>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Claims"
          description={CLAIM_PACK_NOTICE}
          action={
            canManage &&
            claimPackAllowed && (
              <Button
                size="sm"
                onClick={() => setClaimDialog('new')}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Start a claim
              </Button>
            )
          }
        />
        {claims.length === 0 ? (
          <EmptyState icon={<FileStack className="size-5" aria-hidden />} title="No claims yet">
            Start a claim to gather the invoice, records and prescriptions into one PDF you can send
            to your insurer, and keep track of what happens next.
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {claims.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <button
                    type="button"
                    onClick={() => setClaimDialog(c)}
                    className="text-left text-[15px] font-semibold text-ink hover:underline"
                  >
                    {c.title}
                  </button>
                  <p className="text-sm text-muted">
                    {c.petName}
                    {c.insurerName ? ` · ${c.insurerName}` : ''}
                    {c.incidentDate ? ` · ${shortDate(c.incidentDate, year)}` : ''} ·{' '}
                    {c.documents.length} document
                    {c.documents.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  <SourceTag>{CLAIM_STATUS_LABEL[c.status]}</SourceTag>
                  {c.claimedAmountCents != null && (
                    <span className="tabular mt-1 text-sm text-muted">
                      Claimed {formatMoney(c.claimedAmountCents)}
                      {c.reimbursedAmountCents != null &&
                        ` · received ${formatMoney(c.reimbursedAmountCents)}`}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PolicyDialog
        state={policyDialog}
        pets={pets.filter((p) => p.canManage)}
        onClose={() => {
          setPolicyDialog(null);
          clearQuery();
        }}
        onSaved={(msg) => {
          setPolicyDialog(null);
          clearQuery();
          refresh(msg);
        }}
      />
      <ClaimDialog
        claim={claimDialog}
        policies={policies}
        pets={pets.filter((p) => p.canManage)}
        onClose={() => {
          setClaimDialog(null);
          clearQuery();
        }}
        onSaved={(msg, c) => {
          setNotice(msg);
          if (c) setClaimDialog(c);
          router.refresh();
        }}
        onDelete={(c) => {
          setClaimDialog(null);
          setDeleting({ kind: 'claim', id: c.id, name: c.title });
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={deleting?.kind === 'policy' ? 'Delete this policy?' : 'Delete this claim?'}
        confirmLabel="Delete"
        loading={delPending}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      >
        {deleting?.kind === 'policy'
          ? `The ${deleting.name} policy and its renewal reminder will be removed. Claims you made under it stay, without the policy link. Your documents are not deleted.`
          : `“${deleting?.name}” will be removed. Your documents stay in the Care Inbox.`}
      </ConfirmDialog>
    </div>
  );
}

function PolicyDialog({
  state,
  pets,
  onClose,
  onSaved,
}: {
  state: { policy: PolicyDto | null; fromDoc?: MoneyReadyItemDto } | null;
  pets: WalletPet[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  return (
    <Dialog
      open={state !== null}
      onClose={onClose}
      wide
      title={state?.policy ? 'Edit policy' : 'Add a policy'}
      description={
        state?.fromDoc
          ? `Filled in from “${state.fromDoc.documentTitle}”. Check each field before you save.`
          : 'Enter what your policy documents say. Only your insurer can confirm what’s covered.'
      }
    >
      {state && (
        <PolicyForm
          key={state.policy?.id ?? state.fromDoc?.documentId ?? 'new'}
          {...state}
          pets={pets}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}

function PolicyForm({
  policy,
  fromDoc,
  pets,
  onClose,
  onSaved,
}: {
  policy: PolicyDto | null;
  fromDoc?: MoneyReadyItemDto;
  pets: WalletPet[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [f, setF] = useState({
    petId: policy?.petId ?? fromDoc?.petId ?? pets[0]?.id ?? '',
    insurerName: policy?.insurerName ?? fromDoc?.suggestion.insurerName ?? '',
    planName: policy?.planName ?? '',
    policyNumber: policy?.policyNumber ?? fromDoc?.suggestion.policyNumber ?? '',
    startDate: policy?.startDate ?? '',
    renewalDate: policy?.renewalDate ?? '',
    premium: centsToInput(policy?.premiumCents),
    premiumInterval: policy?.premiumInterval ?? 'monthly',
    deductible: centsToInput(policy?.deductibleCents),
    deductibleType: policy?.deductibleType ?? 'annual',
    rate: policy?.reimbursementRatePct?.toString() ?? '',
    limit: centsToInput(policy?.annualLimitCents),
    coverageDetails: policy?.coverageDetails ?? '',
    reimbursementInfo: policy?.reimbursementInfo ?? '',
    notes: policy?.notes ?? '',
    status: policy?.status ?? 'active',
    remindRenewal: policy?.remindRenewal ?? true,
    renewalLeadDays: String(policy?.renewalLeadDays ?? 14),
  });
  const [moneyErr, setMoneyErr] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const { submit, pending, fieldErrors, formError } = useSubmit(null, (body: object) =>
    policy
      ? apiFetch<PolicyDto>(`/insurance/policies/${policy.id}`, { method: 'PATCH', body })
      : apiFetch<PolicyDto>('/insurance/policies', { body }),
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const premium = money(f.premium);
    const deductible = money(f.deductible);
    const limit = money(f.limit);
    if (f.premium.trim() && premium === null) errs.premium = 'Enter an amount like 45.99.';
    if (f.deductible.trim() && deductible === null) errs.deductible = 'Enter an amount like 250.';
    if (f.limit.trim() && limit === null) errs.limit = 'Enter an amount like 10000.';
    const rate = f.rate.trim() ? Number(f.rate) : null;
    if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100))
      errs.rate = 'Enter a percentage from 0 to 100.';
    setMoneyErr(errs);
    if (Object.keys(errs).length) return;
    const body = {
      ...(policy
        ? {}
        : { petId: f.petId, ...(fromDoc ? { fromReadyDocumentId: fromDoc.documentId } : {}) }),
      insurerName: f.insurerName,
      planName: f.planName || null,
      policyNumber: f.policyNumber || null,
      startDate: f.startDate || null,
      renewalDate: f.renewalDate || null,
      premiumCents: premium,
      premiumInterval: premium != null ? f.premiumInterval : null,
      deductibleCents: deductible,
      deductibleType: deductible != null ? f.deductibleType : null,
      reimbursementRatePct: rate,
      annualLimitCents: limit,
      coverageDetails: f.coverageDetails || null,
      reimbursementInfo: f.reimbursementInfo || null,
      notes: f.notes || null,
      status: f.status,
      remindRenewal: f.remindRenewal,
      renewalLeadDays: Number(f.renewalLeadDays),
    };
    const saved = await submit(body);
    if (saved)
      onSaved(
        policy ? 'Policy updated.' : `Added the ${saved.insurerName} policy for ${saved.petName}.`,
      );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        {!policy && (
          <SelectField
            label="Pet"
            value={f.petId}
            onChange={(e) => set('petId', e.target.value)}
            error={fieldErrors.petId}
          >
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          label="Insurance company"
          value={f.insurerName}
          onChange={(e) => set('insurerName', e.target.value)}
          error={fieldErrors.insurerName}
          required
          maxLength={120}
        />
        <TextField
          label="Plan name (optional)"
          value={f.planName}
          onChange={(e) => set('planName', e.target.value)}
          maxLength={120}
        />
        <TextField
          label="Policy number (optional)"
          value={f.policyNumber}
          onChange={(e) => set('policyNumber', e.target.value)}
          maxLength={80}
        />
        <TextField
          label="Start date (optional)"
          type="date"
          value={f.startDate}
          onChange={(e) => set('startDate', e.target.value)}
        />
        <TextField
          label="Renewal date (optional)"
          type="date"
          value={f.renewalDate}
          onChange={(e) => set('renewalDate', e.target.value)}
          error={fieldErrors.renewalDate}
        />
        <MoneyField
          label="Premium (optional)"
          value={f.premium}
          onChange={(v) => set('premium', v)}
          error={moneyErr.premium}
        />
        <SelectField
          label="Paid"
          value={f.premiumInterval}
          onChange={(e) => set('premiumInterval', e.target.value as typeof f.premiumInterval)}
          error={fieldErrors.premiumInterval}
        >
          {PREMIUM_INTERVALS.map((i) => (
            <option key={i} value={i}>
              {PREMIUM_INTERVAL_LABEL[i]}
            </option>
          ))}
        </SelectField>
        <MoneyField
          label="Deductible (optional)"
          value={f.deductible}
          onChange={(v) => set('deductible', v)}
          error={moneyErr.deductible}
        />
        <SelectField
          label="Deductible applies"
          value={f.deductibleType}
          onChange={(e) => set('deductibleType', e.target.value as typeof f.deductibleType)}
        >
          {DEDUCTIBLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {DEDUCTIBLE_TYPE_LABEL[t]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Reimbursement rate % (optional)"
          inputMode="numeric"
          value={f.rate}
          onChange={(e) => set('rate', e.target.value)}
          error={moneyErr.rate ?? fieldErrors.reimbursementRatePct}
        />
        <MoneyField
          label="Annual limit (optional)"
          value={f.limit}
          onChange={(v) => set('limit', v)}
          error={moneyErr.limit}
        />
      </div>
      <TextAreaField
        label="Coverage details (optional)"
        hint="Copy what your policy says. PawPilot doesn’t interpret coverage."
        rows={3}
        value={f.coverageDetails}
        onChange={(e) => set('coverageDetails', e.target.value)}
        maxLength={4000}
      />
      <TextAreaField
        label="How to get reimbursed (optional)"
        rows={2}
        value={f.reimbursementInfo}
        onChange={(e) => set('reimbursementInfo', e.target.value)}
        maxLength={2000}
      />
      <TextAreaField
        label="Notes (optional)"
        rows={2}
        value={f.notes}
        onChange={(e) => set('notes', e.target.value)}
        maxLength={2000}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <CheckboxField
          label="Remind me before it renews"
          checked={f.remindRenewal}
          onChange={(e) => set('remindRenewal', e.target.checked)}
        />
        {f.remindRenewal && (
          <SelectField
            label="How early"
            value={f.renewalLeadDays}
            onChange={(e) => set('renewalLeadDays', e.target.value)}
          >
            {[3, 7, 14, 30, 60].map((d) => (
              <option key={d} value={d}>
                {d} days before
              </option>
            ))}
          </SelectField>
        )}
        {policy && (
          <SelectField
            label="Status"
            value={f.status}
            onChange={(e) => set('status', e.target.value as 'active' | 'ended')}
          >
            <option value="active">Active</option>
            <option value="ended">Ended</option>
          </SelectField>
        )}
      </div>
      {f.remindRenewal && !f.renewalDate && (
        <p className="text-sm text-muted">Add a renewal date to get the reminder.</p>
      )}
      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {policy ? 'Save changes' : 'Add policy'}
        </Button>
      </div>
    </form>
  );
}

interface Candidate {
  documentId: string;
  title: string;
  documentType: string | null;
  documentDate: string | null;
  mimeType: string;
  pageCount: number | null;
  suggestedRole: ClaimDocRole;
  inPack: boolean;
}

function ClaimDialog({
  claim,
  policies,
  pets,
  onClose,
  onSaved,
  onDelete,
}: {
  claim: ClaimDto | 'new' | null;
  policies: PolicyDto[];
  pets: WalletPet[];
  onClose: () => void;
  onSaved: (msg: string, c?: ClaimDto) => void;
  onDelete: (c: ClaimDto) => void;
}) {
  const c = claim && claim !== 'new' ? claim : null;
  return (
    <Dialog
      open={claim !== null}
      onClose={onClose}
      wide
      title={c ? c.title : 'Start a claim'}
      description={
        c ? `${c.petName}${c.insurerName ? ` · ${c.insurerName}` : ''}` : CLAIM_PACK_NOTICE
      }
    >
      {claim === 'new' && (
        <ClaimForm
          policies={policies}
          pets={pets}
          onClose={onClose}
          onSaved={(m, x) => onSaved(m, x)}
        />
      )}
      {c && (
        <ClaimDetail
          key={c.id + c.updatedAt}
          claim={c}
          policies={policies}
          onSaved={onSaved}
          onDelete={onDelete}
        />
      )}
    </Dialog>
  );
}

function ClaimForm({
  claim,
  policies,
  pets,
  onClose,
  onSaved,
}: {
  claim?: ClaimDto;
  policies: PolicyDto[];
  pets: WalletPet[];
  onClose?: () => void;
  onSaved: (msg: string, c: ClaimDto) => void;
}) {
  const [petId, setPetId] = useState(claim?.petId ?? pets[0]?.id ?? '');
  const petPolicies = policies.filter((p) => p.petId === petId);
  const [f, setF] = useState({
    title: claim?.title ?? '',
    policyId: claim?.policyId ?? petPolicies[0]?.id ?? '',
    claimReference: claim?.claimReference ?? '',
    incidentDate: claim?.incidentDate ?? '',
    claimDate: claim?.claimDate ?? '',
    claimed: centsToInput(claim?.claimedAmountCents),
    reimbursed: centsToInput(claim?.reimbursedAmountCents),
    status: (claim?.status ?? 'draft') as ClaimStatus,
    notes: claim?.notes ?? '',
  });
  const [moneyErr, setMoneyErr] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const { submit, pending, fieldErrors, formError } = useSubmit(null, (body: object) =>
    claim
      ? apiFetch<ClaimDto>(`/insurance/claims/${claim.id}`, { method: 'PATCH', body })
      : apiFetch<ClaimDto>('/insurance/claims', { body }),
  );
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const claimed = money(f.claimed);
    const reimbursed = money(f.reimbursed);
    const errs: Record<string, string> = {};
    if (f.claimed.trim() && claimed === null) errs.claimed = 'Enter an amount like 184.50.';
    if (f.reimbursed.trim() && reimbursed === null) errs.reimbursed = 'Enter an amount like 120.';
    setMoneyErr(errs);
    if (Object.keys(errs).length) return;
    const saved = await submit({
      ...(claim ? {} : { petId }),
      title: f.title,
      policyId: f.policyId || null,
      claimReference: f.claimReference || null,
      incidentDate: f.incidentDate || null,
      claimDate: f.claimDate || null,
      claimedAmountCents: claimed,
      reimbursedAmountCents: reimbursed,
      status: f.status,
      notes: f.notes || null,
    });
    if (saved) onSaved(claim ? 'Claim updated.' : 'Claim started. Now add its documents.', saved);
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        {!claim && (
          <SelectField
            label="Pet"
            value={petId}
            onChange={(e) => {
              setPetId(e.target.value);
              set('policyId', policies.find((p) => p.petId === e.target.value)?.id ?? '');
            }}
          >
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          label="Short name"
          placeholder="Ear infection, March"
          value={f.title}
          onChange={(e) => set('title', e.target.value)}
          error={fieldErrors.title}
          required
          maxLength={120}
        />
        <SelectField
          label="Policy"
          value={f.policyId}
          onChange={(e) => set('policyId', e.target.value)}
        >
          <option value="">No policy linked</option>
          {(claim ? policies.filter((p) => p.petId === claim.petId) : petPolicies).map((p) => (
            <option key={p.id} value={p.id}>
              {p.insurerName}
              {p.policyNumber ? ` · ${p.policyNumber}` : ''}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Date of the visit or incident (optional)"
          type="date"
          value={f.incidentDate}
          onChange={(e) => set('incidentDate', e.target.value)}
        />
        <TextField
          label="Date you sent the claim (optional)"
          type="date"
          value={f.claimDate}
          onChange={(e) => set('claimDate', e.target.value)}
        />
        <TextField
          label="Insurer’s claim number (optional)"
          value={f.claimReference}
          onChange={(e) => set('claimReference', e.target.value)}
          maxLength={80}
        />
        <SelectField
          label="Where it stands"
          value={f.status}
          onChange={(e) => set('status', e.target.value as ClaimStatus)}
        >
          {CLAIM_STATUSES.map((s) => (
            <option key={s} value={s}>
              {CLAIM_STATUS_LABEL[s]}
            </option>
          ))}
        </SelectField>
        <MoneyField
          label="Amount claimed (optional)"
          value={f.claimed}
          onChange={(v) => set('claimed', v)}
          error={moneyErr.claimed}
        />
        <MoneyField
          label="Amount received (optional)"
          value={f.reimbursed}
          onChange={(v) => set('reimbursed', v)}
          error={moneyErr.reimbursed}
        />
      </div>
      <TextAreaField
        label="Notes (optional)"
        rows={2}
        value={f.notes}
        onChange={(e) => set('notes', e.target.value)}
        maxLength={4000}
      />
      <div className="flex flex-wrap justify-end gap-3">
        {onClose && (
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={pending}>
          {claim ? 'Save claim details' : 'Start claim'}
        </Button>
      </div>
    </form>
  );
}

function ClaimDetail({
  claim,
  policies,
  onSaved,
  onDelete,
}: {
  claim: ClaimDto;
  policies: PolicyDto[];
  onSaved: (msg: string, c?: ClaimDto) => void;
  onDelete: (c: ClaimDto) => void;
}) {
  const [tab, setTab] = useState<'pack' | 'details'>('pack');
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [chosen, setChosen] = useState(
    claim.documents.map((d) => ({ documentId: d.documentId, role: d.role })),
  );
  const [order, setOrder] = useState<'chronological' | 'custom'>('chronological');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty =
    JSON.stringify(chosen) !==
    JSON.stringify(claim.documents.map((d) => ({ documentId: d.documentId, role: d.role })));
  useEffect(() => {
    apiFetch<{ data: Candidate[] }>(`/insurance/claims/${claim.id}/documents`)
      .then((r) => setCandidates(r.data))
      .catch((e: Error) => setError(e.message));
  }, [claim.id]);

  async function savePack() {
    setSaving(true);
    setError(null);
    try {
      const c = await apiFetch<ClaimDto>(`/insurance/claims/${claim.id}/documents`, {
        method: 'PUT',
        body: { documents: chosen.map((d) => ({ ...d, checklistDone: false })), order },
      });
      onSaved('Claim pack documents saved.', c);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t save the documents.');
    } finally {
      setSaving(false);
    }
  }
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= chosen.length) return;
    const next = [...chosen];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setChosen(next);
    setOrder('custom');
  };
  const checklist = claimChecklist(chosen);
  const titleOf = (id: string) =>
    candidates?.find((c) => c.documentId === id)?.title ??
    claim.documents.find((d) => d.documentId === id)?.title ??
    'Document';

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Claim"
        className="inline-flex w-max rounded-full border border-line p-0.5"
      >
        {(['pack', 'details'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-9 rounded-full px-4 text-sm font-semibold ${tab === t ? 'bg-primary text-on-primary' : 'text-ink'}`}
          >
            {t === 'pack' ? 'Claim pack' : 'Details and status'}
          </button>
        ))}
      </div>
      {tab === 'details' ? (
        <>
          <ClaimForm claim={claim} policies={policies} pets={[]} onSaved={onSaved} />
          {claim.canEdit && (
            <div className="border-t border-line pt-4">
              <Button
                variant="ghost"
                onClick={() => onDelete(claim)}
                icon={<Trash2 className="size-4" aria-hidden />}
              >
                Delete claim
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          {error && <Alert tone="danger">{error}</Alert>}
          <section aria-labelledby="checklist-h">
            <h3 id="checklist-h" className="mb-2 text-base font-bold">
              Checklist
            </h3>
            <ul className="flex flex-col gap-1.5 text-[15px]">
              {checklist.map((i) => (
                <li key={i.key} className="flex items-start gap-2">
                  <span
                    aria-hidden
                    className={`mt-1 inline-block size-3 rounded-full ${i.done ? 'bg-success' : 'border-2 border-line'}`}
                  />
                  <span>
                    {i.label}
                    <span className="sr-only">
                      {i.done ? ' — included' : ' — not included yet'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="docs-h" className="flex flex-col gap-3">
            <h3 id="docs-h" className="text-base font-bold">
              Documents for {claim.petName}
            </h3>
            {!candidates ? (
              <p className="text-[15px] text-muted">Loading documents…</p>
            ) : candidates.length === 0 ? (
              <p className="text-[15px] text-muted">
                No documents for {claim.petName} yet.{' '}
                <Link
                  href="/inbox?upload=1"
                  className="font-semibold text-primary-strong underline"
                >
                  Upload the invoice and records
                </Link>{' '}
                first.
              </p>
            ) : (
              <ul className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-md border border-line">
                {candidates.map((d) => {
                  const sel = chosen.find((x) => x.documentId === d.documentId);
                  return (
                    <li key={d.documentId} className="flex flex-wrap items-center gap-3 px-3 py-2">
                      <label className="flex min-w-0 flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          className="size-5 accent-[var(--pp-primary)]"
                          checked={Boolean(sel)}
                          disabled={!claim.canEdit}
                          onChange={(e) =>
                            setChosen(
                              e.target.checked
                                ? [...chosen, { documentId: d.documentId, role: d.suggestedRole }]
                                : chosen.filter((x) => x.documentId !== d.documentId),
                            )
                          }
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-[15px] font-semibold">
                            {d.title}
                          </span>
                          <span className="block text-sm text-muted">
                            {d.documentDate ? longDate(d.documentDate) : 'No date'}
                            {d.pageCount
                              ? ` · ${d.pageCount} page${d.pageCount === 1 ? '' : 's'}`
                              : ''}
                          </span>
                        </span>
                      </label>
                      {sel && (
                        <select
                          aria-label={`What “${d.title}” is`}
                          value={sel.role}
                          disabled={!claim.canEdit}
                          onChange={(e) =>
                            setChosen(
                              chosen.map((x) =>
                                x.documentId === d.documentId
                                  ? { ...x, role: e.target.value as ClaimDocRole }
                                  : x,
                              ),
                            )
                          }
                          className="min-h-10 rounded-md border border-line bg-surface px-2 text-sm"
                        >
                          {CLAIM_DOC_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {CLAIM_DOC_ROLE_LABEL[r]}
                            </option>
                          ))}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {chosen.length > 1 && (
            <section aria-labelledby="order-h" className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="order-h" className="text-base font-bold">
                  Order in the pack
                </h3>
                <SelectField
                  label="Order"
                  value={order}
                  onChange={(e) => setOrder(e.target.value as 'chronological' | 'custom')}
                >
                  <option value="chronological">By document date</option>
                  <option value="custom">As listed below</option>
                </SelectField>
              </div>
              {order === 'custom' && (
                <ol className="flex flex-col gap-1">
                  {chosen.map((d, i) => (
                    <li key={d.documentId} className="flex items-center gap-2 text-[15px]">
                      <span className="tabular w-6 text-muted">{i + 1}.</span>
                      <span className="min-w-0 flex-1 truncate">{titleOf(d.documentId)}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        Up
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        disabled={i === chosen.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        Down
                      </Button>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            {claim.canEdit && (
              <Button
                onClick={savePack}
                loading={saving}
                disabled={!dirty && order === 'chronological'}
              >
                Save documents
              </Button>
            )}
            {claim.documents.length > 0 && !dirty ? (
              <a
                href={`/api/v1/insurance/claims/${claim.id}/pack`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-5 text-[15px] font-semibold text-ink hover:bg-surface-muted"
              >
                <Download className="size-4" aria-hidden /> Download claim pack (PDF)
              </a>
            ) : (
              <p className="text-sm text-muted">
                {dirty
                  ? 'Save your changes to download the pack.'
                  : 'Add at least one document to build the pack.'}
              </p>
            )}
          </div>
          <p className="text-sm text-muted">
            {CLAIM_PACK_NOTICE} The pack starts with a cover page listing the claim details, the
            checklist and every document with its page number.
          </p>
        </>
      )}
    </div>
  );
}
