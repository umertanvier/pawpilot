import { ButtonLink } from '@/components/ui/button';
import { Logo } from '@/components/logo';

export default function NotFound() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-4 px-4"
    >
      <Logo />
      <h1 className="text-[32px] font-extrabold tracking-tight text-ink">
        We couldn’t find that page.
      </h1>
      <p className="text-[17px] text-muted">The link may be old, or the page may have moved.</p>
      <ButtonLink href="/">Go to the home page</ButtonLink>
    </main>
  );
}
