'use client';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui/button';
import { UploadPanel } from './upload-panel';

export function UploadToggle(props: {
  pets: { id: string; name: string }[];
  defaultPetId?: string;
  ai: { configured: boolean; consent: boolean; readsLeft: number };
  startOpen?: boolean;
  canUpload: boolean;
}) {
  const [open, setOpen] = useState(Boolean(props.startOpen));
  if (!props.canUpload) return null;
  return open ? (
    <div className="basis-full">
      <UploadPanel {...props} onClose={() => setOpen(false)} />
    </div>
  ) : (
    <Button onClick={() => setOpen(true)} icon={<Upload className="size-4" aria-hidden />}>
      Upload documents
    </Button>
  );
}
