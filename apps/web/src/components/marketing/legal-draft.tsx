import { Alert } from '@/components/ui/alert';

export function LegalDraftNotice() {
  return (
    <Alert tone="warning" title="Draft — not in effect">
      This page is an early draft written during development. It has not been reviewed by a lawyer and will be replaced
      before PawPilot launches.
    </Alert>
  );
}
