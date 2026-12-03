'use client';
import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';

/** "Check again": asks RevenueCat now (after buying in the app, restoring, or changing in a store). */
export function SyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  return (
    <div className="flex flex-col gap-2">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        loading={busy}
        icon={<RefreshCw className="size-4" aria-hidden />}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            await apiFetch('/subscription/sync', { body: {} });
            setMsg({ tone: 'success', text: 'Up to date.' });
            router.refresh();
          } catch (e) {
            setMsg({
              tone: 'danger',
              text: e instanceof ApiClientError ? e.message : 'Please try again.',
            });
          } finally {
            setBusy(false);
          }
        }}
      >
        Check again
      </Button>
    </div>
  );
}
