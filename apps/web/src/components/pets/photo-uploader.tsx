'use client';
import { Camera, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { PetDto } from '@pawpilot/shared';
import { ApiClientError } from '@/lib/api-client';
import { Button } from '../ui/button';

/** Shrinks the photo in the browser (max 2048px JPEG), then uploads; the server re-encodes again. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.9),
  );
}

export function PhotoUploader({ pet }: { pet: PetDto }) {
  if (!pet.permissions.editRecords) return null;
  return (
    <ImageUploader
      endpoint={`/api/v1/pets/${pet.id}/photo`}
      hasPhoto={pet.hasPhoto}
      inputId={`photo-${pet.id}`}
      chooseLabel={`Choose a photo of ${pet.name}`}
    />
  );
}

/** Generic private-photo uploader (pet photos, your profile photo). */
export function ImageUploader({
  endpoint,
  hasPhoto,
  inputId,
  chooseLabel,
}: {
  endpoint: string;
  hasPhoto: boolean;
  inputId: string;
  chooseLabel: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<null | 'upload' | 'remove'>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    setBusy('upload');
    try {
      let blob: Blob;
      try {
        blob = await shrink(file);
      } catch {
        throw new ApiClientError(
          'UNSUPPORTED_MEDIA_TYPE',
          'This browser can’t open that photo. Please choose a JPG or PNG.',
        );
      }
      const res = await fetch(endpoint, {
        method: 'PUT',
        body: blob,
        headers: { 'content-type': 'image/jpeg' },
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new ApiClientError(
          'INTERNAL',
          j?.error?.message ?? 'The photo didn’t upload. Please try again.',
        );
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo didn’t upload.');
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          className="sr-only"
          id={inputId}
          aria-label={chooseLabel}
          tabIndex={-1}
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
        <Button
          size="sm"
          variant="secondary"
          loading={busy === 'upload'}
          icon={<Camera className="size-4" aria-hidden />}
          onClick={() => input.current?.click()}
        >
          {hasPhoto ? 'Change photo' : 'Add photo'}
        </Button>
        {hasPhoto && (
          <Button
            size="sm"
            variant="ghost"
            loading={busy === 'remove'}
            icon={<Trash2 className="size-4" aria-hidden />}
            onClick={async () => {
              setBusy('remove');
              await fetch(endpoint, { method: 'DELETE' }).catch(() => {});
              setBusy(null);
              router.refresh();
            }}
          >
            Remove
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">
        Location details are removed from photos when they’re saved.
      </p>
    </div>
  );
}
