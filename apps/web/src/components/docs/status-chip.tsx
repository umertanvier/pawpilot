import { CheckCircle2, Clock, FileText, Loader2, Sparkles, XCircle } from 'lucide-react';
import { DOCUMENT_STATUS_LABEL, type DocumentStatus } from '@pawpilot/shared';

const STYLE: Record<DocumentStatus, { cls: string; Icon: typeof Clock; spin?: boolean }> = {
  uploaded: { cls: 'bg-surface-muted text-ink', Icon: FileText },
  queued: { cls: 'bg-info-bg text-info', Icon: Clock },
  processing: { cls: 'bg-info-bg text-info', Icon: Loader2, spin: true },
  review_required: { cls: 'bg-warning-bg text-warning', Icon: Sparkles },
  confirmed: { cls: 'bg-success-bg text-success', Icon: CheckCircle2 },
  failed: { cls: 'bg-danger-bg text-danger', Icon: XCircle },
  archived: { cls: 'bg-surface-muted text-muted', Icon: FileText },
  cancelled: { cls: 'bg-surface-muted text-muted', Icon: XCircle },
};

export function StatusChip({ status }: { status: DocumentStatus }) {
  const { cls, Icon, spin } = STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold ${cls}`}>
      <Icon className={`size-3.5 ${spin ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />
      {DOCUMENT_STATUS_LABEL[status]}
    </span>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: number }) {
  const label = confidence >= 0.9 ? 'High' : confidence >= 0.7 ? 'Medium' : 'Low';
  const cls =
    label === 'High' ? 'bg-success-bg text-success' : label === 'Medium' ? 'bg-info-bg text-info' : 'bg-warning-bg text-warning';
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`} title={`AI confidence ${Math.round(confidence * 100)}%`}>
      {label} confidence
    </span>
  );
}
