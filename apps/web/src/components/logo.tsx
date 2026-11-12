import Link from 'next/link';

/** PawPilot mark: a paw whose main pad carries a navigation pointer. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="16" fill="var(--pp-primary)" />
      <g fill="var(--pp-bg)">
        <circle cx="20" cy="24" r="5" />
        <circle cx="29" cy="17" r="5" />
        <circle cx="39" cy="17" r="5" />
        <circle cx="47" cy="25" r="5" />
        <path d="M33 29c7 0 13 7 13 14 0 5-4 7-8 6l-5-2-5 2c-4 1-8-1-8-6 0-7 6-14 13-14z" />
      </g>
      <path d="M33 34l4 10-4-2-4 2z" fill="var(--pp-primary)" />
    </svg>
  );
}

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 rounded-md text-lg font-bold tracking-tight text-ink"
    >
      <LogoMark />
      <span>PawPilot</span>
    </Link>
  );
}
