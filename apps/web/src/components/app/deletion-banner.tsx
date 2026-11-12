'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';

export function DeletionBanner({ purgeAt }: { purgeAt: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const date = new Date(purgeAt).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  return (
    <div className="mb-6">
      <Alert tone="warning" title={`Your account is scheduled for deletion on ${date}.`}>
        Everything in households you own will be permanently deleted then.
        <div className="mt-3">
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await apiFetch('/me/deletion', { method: 'DELETE' }).catch(() => {});
              router.refresh();
              setBusy(false);
            }}
          >
            Keep my account
          </Button>
        </div>
      </Alert>
    </div>
  );
}
