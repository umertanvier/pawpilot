'use client';
import { AlertTriangle, CheckCircle2, FileUp, RotateCcw, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';
import { formatBytes } from '@pawpilot/shared';
import { uploadDocument, type UploadResult } from '@/lib/uploader';
import { Button } from '../ui/button';

type Item = {
  id: string;
  file: File;
  state: 'waiting' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
  result?: UploadResult;
};

const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

export function UploadPanel({
  pets,
  defaultPetId,
  ai,
  onClose,
}: {
  pets: { id: string; name: string }[];
  defaultPetId?: string;
  ai: { configured: boolean; consent: boolean; readsLeft: number };
  onClose?: () => void;
}) {
  const router = useRouter();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [petId, setPetId] = useState(defaultPetId ?? pets[0]?.id ?? '');
  const aiReady = ai.configured && ai.consent && ai.readsLeft > 0;
  const [readNow, setReadNow] = useState(aiReady);
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const busy = items.some((i) => i.state === 'uploading');

  const update = (id: string, patch: Partial<Item>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  async function run(queue: Item[]) {
    for (const it of queue) {
      update(it.id, { state: 'uploading', error: undefined });
      try {
        const result = await uploadDocument(it.file, petId, {
          readNow: readNow && aiReady,
          onProgress: (p) => update(it.id, { progress: p }),
        });
        update(it.id, { state: 'done', progress: 1, result });
      } catch (e) {
        update(it.id, { state: 'error', error: e instanceof Error ? e.message : 'The upload failed.' });
      }
    }
    router.refresh();
  }

  function add(files: FileList | File[]) {
    const fresh = [...files].map((file) => ({
      id: crypto.randomUUID(),
      file,
      state: 'waiting' as const,
      progress: 0,
    }));
    setItems((l) => [...l, ...fresh]);
    void run(fresh);
  }

  if (!pets.length)
    return (
      <p className="text-[15px] text-muted">
        Add a pet first — every document is filed under a pet.{' '}
        <Link href="/pets/new" className="font-semibold text-primary-strong underline">
          Add a pet
        </Link>
      </p>
    );

  return (
    <section aria-labelledby="upload-title" className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="upload-title" className="text-lg font-bold text-ink">
            Add documents
          </h2>
          <p className="text-sm text-muted">PDF, JPG or PNG. Photos are cleaned of hidden location details.</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="grid size-10 place-items-center rounded-full text-muted hover:bg-surface-muted"
          >
            <X className="size-5" aria-hidden />
            <span className="sr-only">Close upload panel</span>
          </button>
        )}
      </div>

      {pets.length > 1 ? (
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
          Which pet are these for?
          <select
            value={petId}
            onChange={(e) => setPetId(e.target.value)}
            disabled={busy}
            className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] font-normal"
          >
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-[15px] text-ink">
          Filed under <strong>{pets[0]!.name}</strong>
        </p>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) add(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${
          dragging ? 'border-primary bg-peach/40' : 'border-line bg-bg'
        }`}
      >
        <FileUp className="size-8 text-primary-strong" aria-hidden />
        <p className="text-[15px] text-ink">Drag files here, or</p>
        <input
          ref={input}
          id={inputId}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          aria-label="Choose documents to upload"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files?.length) add(e.target.files);
            e.target.value = '';
          }}
        />
        <Button type="button" onClick={() => input.current?.click()}>
          Choose files
        </Button>
      </div>

      <label className="flex items-start gap-3 text-[15px] text-ink">
        <input
          type="checkbox"
          className="mt-1 size-5 accent-[var(--pp-primary)]"
          checked={readNow && aiReady}
          disabled={!aiReady || busy}
          onChange={(e) => setReadNow(e.target.checked)}
        />
        <span>
          Read with AI after uploading
          <span className="block text-sm text-muted">
            {!ai.configured
              ? 'AI reading isn’t set up yet. Documents are still saved, searchable by name, and PDFs by their text.'
              : !ai.consent
                ? (
                    <>
                      Turn on “Let AI read documents” in{' '}
                      <Link href="/settings/privacy" className="font-semibold text-primary-strong underline">
                        Privacy settings
                      </Link>{' '}
                      first.
                    </>
                  )
                : ai.readsLeft <= 0
                  ? 'You’ve used this month’s AI reads. Documents are still saved.'
                  : `PawPilot reads it and shows you what it found to check. ${ai.readsLeft} read${ai.readsLeft === 1 ? '' : 's'} left this month.`}
          </span>
        </span>
      </label>

      {items.length > 0 && (
        <ul className="flex flex-col divide-y divide-line" aria-live="polite">
          {items.map((it) => {
            const d = it.result?.document;
            return (
              <li key={it.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-3">
                  {it.state === 'done' ? (
                    <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />
                  ) : it.state === 'error' ? (
                    <AlertTriangle className="size-5 shrink-0 text-danger" aria-hidden />
                  ) : (
                    <FileUp className="size-5 shrink-0 text-muted" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{it.file.name}</span>
                  <span className="shrink-0 text-sm text-muted">{formatBytes(it.file.size)}</span>
                </div>
                {(it.state === 'uploading' || it.state === 'waiting') && (
                  <div
                    role="progressbar"
                    aria-label={`Uploading ${it.file.name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(it.progress * 100)}
                    className="h-2 overflow-hidden rounded-full bg-surface-muted"
                  >
                    <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(it.progress * 100)}%` }} />
                  </div>
                )}
                {it.state === 'error' && (
                  <div className="flex flex-wrap items-center gap-3">
                    <p role="alert" className="text-sm font-medium text-danger">
                      {it.error}
                    </p>
                    <Button size="sm" variant="secondary" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => run([it])}>
                      Try again
                    </Button>
                  </div>
                )}
                {it.state === 'done' && d && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <Link href={`/inbox/${d.id}`} className="font-semibold text-primary-strong underline">
                      Open “{d.title}”
                    </Link>
                    <span className="text-muted">
                      {it.result!.readStarted ? 'Reading with AI…' : (it.result!.readMessage ?? 'Saved.')}
                    </span>
                    {d.duplicates.length > 0 && (
                      <Link
                        href={`/inbox/${d.id}/compare/${d.duplicates[0]!.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-warning underline"
                      >
                        <AlertTriangle className="size-4" aria-hidden /> Looks like a file you already have — compare
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
