import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';

type Tone = 'info' | 'success' | 'warning' | 'danger';
const tones: Record<Tone, { cls: string; Icon: typeof Info }> = {
  info: { cls: 'bg-info-bg text-info', Icon: Info },
  success: { cls: 'bg-success-bg text-success', Icon: CheckCircle2 },
  warning: { cls: 'bg-warning-bg text-warning', Icon: AlertTriangle },
  danger: { cls: 'bg-danger-bg text-danger', Icon: XCircle },
};

export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
}) {
  const { cls, Icon } = tones[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-md px-4 py-3 ${cls}`}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="text-[15px] leading-6">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      </div>
    </div>
  );
}
