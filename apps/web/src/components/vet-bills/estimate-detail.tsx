'use client';
import { AlertTriangle, Download, Pencil, Siren, Sparkles, Trash2, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BILL_COPY,
  DOC_KIND_LABEL,
  ITEM_CATEGORY_LABEL,
  formatMoney,
  type BillAnalysisDto,
  type EstimateDto,
  type ExpenseCategoryDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { longDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Fact, SourceTag } from '../money/bits';
import { ExpenseDialog, type WalletPet } from '../money/expense-form';
import { EstimateEditor } from './estimate-editor';
import { QuestionsEditor } from './questions-editor';

const amountText = (i: {
  amountCents: number | null;
  amountLowCents: number | null;
  amountHighCents: number | null;
}) =>
  i.amountCents != null
    ? formatMoney(i.amountCents)
    : i.amountLowCents != null || i.amountHighCents != null
      ? `${formatMoney(i.amountLowCents)}–${formatMoney(i.amountHighCents)}`
      : '—';

export function EstimateDetail({
  estimate: e,
  analysis: initialAnalysis,
  ai,
  pets,
  related,
  relatedEstimate,
  wallet,
  justSaved,
}: {
  estimate: EstimateDto;
  analysis: BillAnalysisDto | null;
  ai: { configured: boolean; consent: boolean };
  pets: { id: string; name: string }[];
  related: { id: string; petId: string; label: string }[];
  relatedEstimate: { id: string; label: string } | null;
  wallet: {
    allowed: boolean;
    categories: ExpenseCategoryDto[];
    pets: WalletPet[];
    canShared: boolean;
  } | null;
  justSaved: boolean;
}) {
  const router = useRouter();
  const [analysis, setAnalysis] = useState(initialAnalysis);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'explain' | 'ai' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(justSaved ? 'Saved.' : null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addExpense, setAddExpense] = useState(false);

  async function explain(useAi: boolean) {
    setBusy(useAi ? 'ai' : 'explain');
    setError(null);
    try {
      const a = await apiFetch<BillAnalysisDto>(`/vet-estimates/${e.id}/analysis`, {
        body: { useAi },
      });
      setAnalysis(a);
      if (a.safety.replaced > 0)
        setNotice(
          `${a.safety.replaced} AI explanation${a.safety.replaced === 1 ? ' was' : 's were'} removed because ${a.safety.replaced === 1 ? 'it' : 'they'} didn’t meet PawPilot’s wording rules. Ask your clinic about ${a.safety.replaced === 1 ? 'that line' : 'those lines'}.`,
        );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Couldn’t explain the bill.');
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    setBusy('delete');
    try {
      await apiFetch(`/vet-estimates/${e.id}`, { method: 'DELETE' });
      router.push('/vet-bills/estimates');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Couldn’t delete it.');
      setBusy(null);
    }
  }

  if (editing)
    return (
      <Card>
        <CardHeader title={`Edit ${e.label}`} />
        <EstimateEditor
          estimate={e}
          pets={pets}
          related={related}
          onCancel={() => setEditing(false)}
        />
      </Card>
    );

  const unclearCount = analysis?.explanations.filter((x) => x.unclear).length ?? 0;
  const unknownCount = analysis?.explanations.filter((x) => x.source === 'none').length ?? 0;
  const isBill = e.docKind !== 'estimate';

  return (
    <div className="flex flex-col gap-6">
      {e.urgent && (
        <div
          className="flex gap-3 rounded-xl border-2 border-danger/40 bg-danger-bg px-4 py-3 text-danger"
          role="alert"
        >
          <Siren className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p className="text-[15px] font-semibold leading-6">{BILL_COPY.urgent}</p>
        </div>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-muted">
              {DOC_KIND_LABEL[e.docKind]} · {e.petName}
            </p>
            <h2 className="text-xl font-bold tracking-tight">{e.label}</h2>
            <p className="text-[15px] text-muted">
              {e.clinicName ?? 'Clinic not entered'}
              {e.documentDate ? ` · ${longDate(e.documentDate)}` : ''}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {e.provenance === 'document_confirmed' && (
                <SourceTag>From a document you confirmed</SourceTag>
              )}
              {e.documentId && (
                <Link
                  href={`/inbox/${e.documentId}`}
                  className="text-sm font-semibold text-primary-strong underline"
                >
                  Open the document
                </Link>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <a
              href={`/api/v1/vet-estimates/${e.id}/summary`}
              className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line px-3.5 text-sm font-semibold hover:bg-surface-muted"
            >
              <Download className="size-4" aria-hidden /> Summary PDF
            </a>
            {isBill && wallet?.allowed && wallet.pets.some((p) => p.canManage) && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAddExpense(true)}
                icon={<Wallet className="size-4" aria-hidden />}
              >
                Add to Pet Wallet
              </Button>
            )}
            {e.canEdit && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditing(true)}
                  icon={<Pencil className="size-4" aria-hidden />}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmDelete(true)}
                  icon={<Trash2 className="size-4" aria-hidden />}
                >
                  Delete
                </Button>
              </>
            )}
          </div>
        </div>
        <dl className="mt-5 grid gap-4 sm:grid-cols-3">
          <Fact label="Total shown">
            <span className="tabular text-xl font-extrabold">
              {e.totalCents != null
                ? formatMoney(e.totalCents)
                : e.totalHighCents != null
                  ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}`
                  : 'Not shown'}
            </span>
          </Fact>
          <Fact label="Lines add up to">
            <span className="tabular text-xl font-extrabold">
              {formatMoney(e.totalsCheck.itemsTotalCents)}
            </span>
          </Fact>
          <Fact label="Check">
            {e.totalsCheck.matches === null
              ? 'Nothing to check yet'
              : e.totalsCheck.matches
                ? 'The lines match the total'
                : 'The lines don’t match the total'}
          </Fact>
        </dl>
        {e.totalsCheck.note && (
          <div className="mt-4">
            <Alert tone="warning">{e.totalsCheck.note}</Alert>
          </div>
        )}
        {(e.exclusions || e.paymentTerms || e.notes) && (
          <div className="mt-4 flex flex-col gap-1.5 text-[15px]">
            {e.exclusions && (
              <p>
                <span className="font-semibold">Not included: </span>
                {e.exclusions}
              </p>
            )}
            {e.paymentTerms && (
              <p>
                <span className="font-semibold">Payment terms: </span>
                {e.paymentTerms}
              </p>
            )}
            {e.notes && <p className="text-muted">{e.notes}</p>}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="What each charge is"
          description={BILL_COPY.disclaimer}
          action={
            e.items.length > 0 && (
              <div className="flex flex-wrap gap-2 print:hidden">
                <Button
                  size="sm"
                  variant={analysis ? 'secondary' : 'primary'}
                  loading={busy === 'explain'}
                  onClick={() => explain(false)}
                >
                  {analysis ? 'Explain again' : 'Explain the charges'}
                </Button>
              </div>
            )
          }
        />
        {e.items.length === 0 ? (
          <p className="text-[15px] text-muted">
            This {isBill ? 'bill' : 'estimate'} has no lines yet.{' '}
            {e.canEdit && 'Edit it to add the lines as they’re written.'}
          </p>
        ) : (
          <ol className="flex flex-col divide-y divide-line">
            {e.items.map((i) => {
              const x = analysis?.explanations.find(
                (a) => a.itemId === i.id || a.lineNo === i.lineNo,
              );
              return (
                <li key={i.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <p className="min-w-0 text-[15px] font-semibold">
                      {i.description}
                      {i.quantity != null && i.quantity !== 1 && (
                        <span className="font-normal text-muted"> × {i.quantity}</span>
                      )}
                    </p>
                    <span className="tabular shrink-0 text-[15px] font-semibold">
                      {amountText(i)}
                    </span>
                  </div>
                  <p className="text-sm text-muted">
                    {ITEM_CATEGORY_LABEL[i.category]}
                    {i.isOptional ? ' · marked optional' : ''}
                    {i.isDeclined ? ' · declined' : ''}
                  </p>
                  {x?.plainEnglish && (
                    <p className="mt-1.5 text-[15px] text-ink">{x.plainEnglish}</p>
                  )}
                  {x && (
                    <p className="mt-1 text-xs text-muted">
                      {x.source === 'glossary'
                        ? BILL_COPY.explanationSource.glossary
                        : x.source === 'ai'
                          ? BILL_COPY.explanationSource.ai
                          : 'PawPilot doesn’t recognize this wording.'}
                    </p>
                  )}
                  {x?.unclear && (
                    <div className="mt-2 rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="size-4" aria-hidden /> Worth asking about
                      </p>
                      <ul className="ml-5 list-disc">
                        {x.unclearReasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                      {x.question && <p className="mt-1">Ask: “{x.question}”</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {analysis && unknownCount > 0 && e.canEdit && (
          <div className="mt-4 rounded-lg border border-line p-4 print:hidden">
            <p className="flex items-center gap-2 text-[15px] font-semibold">
              <Sparkles className="size-4" aria-hidden /> {unknownCount} line
              {unknownCount === 1 ? '' : 's'} PawPilot doesn’t recognize
            </p>
            {!ai.configured ? (
              <p className="mt-1 text-sm text-muted">
                AI explanations aren’t available right now. Ask your clinic what{' '}
                {unknownCount === 1 ? 'this line means' : 'these lines mean'}.
              </p>
            ) : !ai.consent ? (
              <p className="mt-1 text-sm text-muted">
                AI can suggest what the wording usually means. Only the wording of those lines is
                sent — no names or amounts.{' '}
                <Link
                  href="/settings/privacy"
                  className="font-semibold text-primary-strong underline"
                >
                  Turn on AI processing in Privacy settings
                </Link>{' '}
                to use it.
              </p>
            ) : (
              <>
                <p className="mt-1 text-sm text-muted">
                  AI can suggest what the wording usually means. Only the wording of those lines is
                  sent — no names or amounts — and every answer is checked by PawPilot before you
                  see it. Uses one AI message from your plan.
                </p>
                <Button
                  className="mt-3"
                  size="sm"
                  variant="secondary"
                  loading={busy === 'ai'}
                  onClick={() => explain(true)}
                >
                  Explain the rest with AI
                </Button>
              </>
            )}
          </div>
        )}
        {analysis && analysis.possibleDuplicates.length > 0 && (
          <div className="mt-4">
            <Alert tone="info" title="Lines that look alike">
              <ul className="mt-1 flex flex-col gap-1">
                {analysis.possibleDuplicates.map((d) => (
                  <li key={d.lineNos.join('-')}>
                    Lines {d.lineNos[0]} and {d.lineNos[1]}: {d.note}
                  </li>
                ))}
              </ul>
            </Alert>
          </div>
        )}
        {analysis && unclearCount === 0 && unknownCount === 0 && (
          <p className="mt-4 text-sm text-muted">
            Every line has an explanation. If anything still isn’t clear, ask your clinic.
          </p>
        )}
      </Card>

      {analysis?.diff && relatedEstimate && (
        <Card>
          <CardHeader
            title={`Compared with ${relatedEstimate.label}`}
            description={analysis.diff.summary}
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-[15px]">
              <thead>
                <tr className="border-b border-line text-left text-sm text-muted">
                  <th className="py-2 pr-3 font-semibold">On the estimate</th>
                  <th className="py-2 pr-3 font-semibold">On the bill</th>
                  <th className="py-2 text-right font-semibold">Difference</th>
                </tr>
              </thead>
              <tbody>
                {analysis.diff.rows.map((r, idx) => (
                  <tr key={idx} className="border-b border-line/60 align-top">
                    <td className="py-2 pr-3">
                      {r.estimateLine ? (
                        <>
                          {r.estimateLine.description}
                          <span className="tabular block text-sm text-muted">
                            {r.estimateLine.amountCents != null
                              ? formatMoney(r.estimateLine.amountCents)
                              : `${formatMoney(r.estimateLine.lowCents)}–${formatMoney(r.estimateLine.highCents)}`}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted">Not on the estimate</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {r.invoiceLine ? (
                        <>
                          {r.invoiceLine.description}
                          <span className="tabular block text-sm text-muted">
                            {formatMoney(r.invoiceLine.amountCents)}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted">Not on the bill</span>
                      )}
                    </td>
                    <td className="tabular py-2 text-right">
                      {r.differenceCents == null
                        ? '—'
                        : `${r.differenceCents > 0 ? '+' : ''}${formatMoney(r.differenceCents)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="py-2 pr-3 tabular">
                    {analysis.diff.estimateTotalCents != null
                      ? formatMoney(analysis.diff.estimateTotalCents)
                      : `${formatMoney(analysis.diff.estimateLowCents)}–${formatMoney(analysis.diff.estimateHighCents)}`}
                  </td>
                  <td className="py-2 pr-3 tabular">
                    {formatMoney(analysis.diff.invoiceTotalCents)}
                  </td>
                  <td className="py-2 text-right tabular">
                    {analysis.diff.differenceCents == null
                      ? '—'
                      : `${analysis.diff.differenceCents > 0 ? '+' : ''}${formatMoney(analysis.diff.differenceCents)}`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
      {isBill && relatedEstimate && !analysis && (
        <Alert tone="info">
          Press “Explain the charges” to compare this bill with {relatedEstimate.label}.
        </Alert>
      )}

      <QuestionsEditor source={{ type: 'estimate', id: e.id }} />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this estimate?"
        confirmLabel="Delete"
        loading={busy === 'delete'}
        onConfirm={remove}
        onClose={() => setConfirmDelete(false)}
      >
        Its explanations and questions are removed too. Comparisons that would be left with fewer
        than two estimates are removed. The original document stays in your Care Inbox.
      </ConfirmDialog>
      {wallet && (
        <ExpenseDialog
          open={addExpense}
          onClose={() => setAddExpense(false)}
          onSaved={() => {
            setAddExpense(false);
            setNotice('Added to the Pet Wallet.');
          }}
          categories={wallet.categories}
          pets={wallet.pets}
          canShared={wallet.canShared}
          prefill={{
            petId: e.petId,
            amountCents: e.totalCents,
            spentOn: e.documentDate,
            provider: e.clinicName,
            description: e.title,
            categorySlug: e.urgent ? 'emergency_care' : 'vet_visits',
            vetEstimateId: e.id,
          }}
        />
      )}
    </div>
  );
}
