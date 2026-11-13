'use client';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

/** Accessible modal built on the native <dialog> (focus trap, Esc to close, labelled). */
export function Dialog({
  open,
  title,
  description,
  children,
  onClose,
  wide,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const programmatic = useRef(false);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) {
      // Closed by the page (not by Esc or the X): don't report it as the person closing it.
      programmatic.current = true;
      d.close();
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={() => {
        if (programmatic.current) programmatic.current = false;
        else onClose();
      }}
      aria-labelledby={`${id}-t`}
      className={`m-auto max-h-[92dvh] overflow-y-auto rounded-xl bg-surface p-0 text-ink shadow-raised backdrop:bg-black/40`}
      style={{ width: `min(94vw, ${wide ? 720 : 560}px)` }}
    >
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 id={`${id}-t`} className="text-xl font-bold tracking-tight">
                {title}
              </h2>
              {description && <div className="mt-1 text-[15px] text-muted">{description}</div>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-surface-muted"
            >
              <X className="size-5" aria-hidden />
              <span className="sr-only">Close</span>
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
