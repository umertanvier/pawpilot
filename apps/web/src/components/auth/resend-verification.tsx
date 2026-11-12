'use client';
import { useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Button } from '../ui/button';

export function ResendVerification({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  return (
    <div>
      <Button
        variant="secondary"
        size="sm"
        loading={state === 'sending'}
        disabled={state === 'sent'}
        onClick={async () => {
          setState('sending');
          try {
            await apiFetch('/auth/resend-verification', { body: { email } });
            setState('sent');
          } catch (e) {
            setState('error');
            setMsg(e instanceof ApiClientError ? e.message : 'Please try again.');
          }
        }}
      >
        {state === 'sent' ? 'Link sent again' : 'Send the link again'}
      </Button>
      {state === 'error' && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {msg}
        </p>
      )}
    </div>
  );
}
