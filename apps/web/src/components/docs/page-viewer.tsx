'use client';
import { ChevronLeft, ChevronRight, Download, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { buttonClass } from '../ui/button';

/** Shows a document one page at a time (as pictures made on the server — no PDF plugin needed). */
export function PageViewer({
  docId,
  title,
  pageCount,
  page: controlledPage,
  onPageChange,
  compact,
}: {
  docId: string;
  title: string;
  pageCount: number;
  page?: number;
  onPageChange?: (p: number) => void;
  compact?: boolean;
}) {
  const [own, setOwn] = useState(1);
  const page = controlledPage ?? own;
  const setPage = (p: number) => {
    const n = Math.min(Math.max(1, p), pageCount);
    if (onPageChange) onPageChange(n);
    else setOwn(n);
  };
  const src = `/api/v1/documents/${docId}/pages/${page}`;
  // Remember which picture finished loading (or failed), so changing page resets naturally.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const loaded = loadedSrc === src;
  const failed = failedSrc === src;
  return (
    <figure className="flex flex-col gap-3">
      <div className={`relative overflow-hidden rounded-lg border border-line bg-white ${compact ? 'max-h-[60vh]' : ''}`}>
        {!loaded && !failed && <div className="aspect-[8.5/11] w-full animate-pulse bg-surface-muted motion-reduce:animate-none" />}
        {failed ? (
          <p className="p-6 text-[15px] text-danger">This page couldn’t be shown. You can still download the original.</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked page image
          <img
            key={src}
            src={src}
            alt={`${title}, page ${page} of ${pageCount}`}
            onLoad={() => setLoadedSrc(src)}
            onError={() => setFailedSrc(src)}
            className={`w-full ${loaded ? '' : 'absolute inset-0 opacity-0'} ${compact ? 'max-h-[60vh] object-contain' : ''}`}
          />
        )}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPage(page - 1)}
            disabled={page <= 1}
            className="grid size-10 place-items-center rounded-full text-ink hover:bg-surface-muted disabled:opacity-40"
          >
            <ChevronLeft className="size-5" aria-hidden />
            <span className="sr-only">Previous page</span>
          </button>
          <span className="min-w-24 text-center text-sm text-ink" aria-live="polite">
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            onClick={() => setPage(page + 1)}
            disabled={page >= pageCount}
            className="grid size-10 place-items-center rounded-full text-ink hover:bg-surface-muted disabled:opacity-40"
          >
            <ChevronRight className="size-5" aria-hidden />
            <span className="sr-only">Next page</span>
          </button>
        </div>
        <div className="flex items-center gap-1">
          <a href={src} target="_blank" rel="noopener" className={buttonClass('ghost', 'sm')}>
            <Maximize2 className="size-4" aria-hidden /> Full size
          </a>
          <a href={`/api/v1/documents/${docId}/file`} className={buttonClass('ghost', 'sm')}>
            <Download className="size-4" aria-hidden /> Download
          </a>
        </div>
      </figcaption>
    </figure>
  );
}
