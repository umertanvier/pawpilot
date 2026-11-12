'use client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Alert tone="danger" title="This page didn’t load">
        Something went wrong while loading your information. Your data is safe. Try again, or
        contact support if it keeps happening.
      </Alert>
      <div>
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
