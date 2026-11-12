import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/plus-jakarta-sans';
import './globals.css';
import { themeStylesheet } from '@pawpilot/design-tokens';

const baseUrl = process.env.NEXT_PUBLIC_APP_BASE_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: 'PawPilot — Your pet’s entire care life, under control',
    template: '%s · PawPilot',
  },
  description:
    'Upload your pet’s paperwork once. PawPilot organizes records, reminders, family care, expenses and vet bills for dogs and cats.',
  applicationName: 'PawPilot',
  openGraph: { type: 'website', siteName: 'PawPilot', locale: 'en_US' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FBF7F2' },
    { media: '(prefers-color-scheme: dark)', color: '#1A1612' },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-US">
      <head>
        <style id="pp-theme" dangerouslySetInnerHTML={{ __html: themeStylesheet() }} />
      </head>
      <body className="min-h-dvh bg-bg text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:shadow-raised"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
