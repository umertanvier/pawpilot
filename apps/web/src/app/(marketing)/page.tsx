import type { Metadata } from 'next';
import {
  BadgeDollarSign,
  CalendarHeart,
  FileStack,
  HandHeart,
  Share2,
  Stethoscope,
} from 'lucide-react';
import { PaperworkVisual } from '@/components/marketing/paperwork-visual';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = {
  title: { absolute: 'PawPilot — Your pet’s entire care life, under control' },
  alternates: { canonical: '/' },
};

const pillars = [
  {
    Icon: FileStack,
    tile: 'bg-peach',
    title: 'Care Inbox',
    body: 'Snap or upload invoices, certificates, prescriptions and lab reports. PawPilot reads them and shows you what it found.',
  },
  {
    Icon: CalendarHeart,
    tile: 'bg-mint',
    title: 'Health history and reminders',
    body: 'A timeline for each pet, plus medication, vaccine and preventive-care reminders based on dates you confirm.',
  },
  {
    Icon: HandHeart,
    tile: 'bg-lavender',
    title: 'Family and pet sitters',
    body: 'Share tasks with the people who help, choose exactly what each person sees, and give sitters access that ends on its own.',
  },
  {
    Icon: BadgeDollarSign,
    tile: 'bg-sky',
    title: 'Pet Wallet and insurance',
    body: 'Track what you spend per pet, keep policy details together, and build a tidy document pack when it’s time to file a claim.',
  },
  {
    Icon: Stethoscope,
    tile: 'bg-peach',
    title: 'Vet Bill Rescue',
    body: 'Understand an estimate line by line, compare estimates, get questions to ask your vet, and find assistance programs near you.',
  },
  {
    Icon: Share2,
    tile: 'bg-mint',
    title: 'Records you can share',
    body: 'An emergency card, a health passport and a handover sheet for sitters — shared only when you choose, with links that expire.',
  },
];

const nevers = [
  [
    'Diagnose your pet or change a dose',
    'Doses are stored exactly as your vet wrote them. Medical questions go to your veterinarian.',
  ],
  [
    'Save an AI guess as fact',
    'Anything read from a document waits for your review before it becomes a record or a reminder.',
  ],
  [
    'Share anything without you',
    'Every shared link is your choice, shows only what you pick, and can be switched off instantly.',
  ],
  [
    'Sell your information',
    'Your pets’ records and your household details are private. No ad trackers.',
  ],
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-8 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-16">
        <div>
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-sm font-medium text-muted shadow-card">
            For dog and cat households
          </p>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.025em] text-ink sm:text-[56px]">
            Upload your pet’s paperwork once.
            <span className="block text-primary-strong">PawPilot organizes what happens next.</span>
          </h1>
          <p className="mt-6 max-w-[52ch] text-lg leading-8 text-muted">
            Vet invoices, vaccine certificates and prescriptions become confirmed records, timely
            reminders and a clear picture of what care costs — shared with the people who help you
            look after them.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/sign-up" size="lg">
              Create your free account
            </ButtonLink>
            <ButtonLink href="/pricing" size="lg" variant="secondary">
              See plans
            </ButtonLink>
          </div>
        </div>
        <PaperworkVisual />
      </section>

      <section aria-labelledby="how-title" className="bg-surface-muted/60 py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <h2
            id="how-title"
            className="text-[28px] font-bold tracking-tight text-ink sm:text-[34px]"
          >
            How it works
          </h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              [
                'Add your pets and upload what you have',
                'Photos of paper records work. So do PDFs from your clinic’s email.',
              ],
              [
                'Check what PawPilot found',
                'You see the original next to each detail, fix anything that’s off, and confirm.',
              ],
              [
                'Stay ahead of care',
                'Reminders, a health timeline and spending totals build themselves from what you confirmed.',
              ],
            ].map(([title, body], i) => (
              <li key={title} className="relative rounded-xl bg-surface p-6 shadow-card">
                <span className="grid size-9 place-items-center rounded-full bg-primary text-sm font-bold text-on-primary tabular">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-lg font-bold text-ink">{title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="pillars-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
        <h2
          id="pillars-title"
          className="max-w-[24ch] text-[28px] font-bold tracking-tight text-ink sm:text-[34px]"
        >
          One place for the whole care routine
        </h2>
        <p className="mt-3 max-w-[60ch] text-[17px] text-muted">
          PawPilot is in active development and these tools arrive in stages. Your account works
          across the website, iPhone and Android.
        </p>
        <ul className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-2">
          {pillars.map(({ Icon, tile, title, body }) => (
            <li key={title} className="flex gap-4">
              <span
                className={`grid size-12 shrink-0 place-items-center rounded-lg ${tile} text-primary-strong`}
              >
                <Icon className="size-6" aria-hidden />
              </span>
              <div>
                <h3 className="text-lg font-bold text-ink">{title}</h3>
                <p className="mt-1 max-w-[52ch] text-[15px] leading-6 text-muted">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="never-title" className="mx-auto max-w-6xl px-4 sm:px-8">
        <div className="rounded-xl bg-ink px-6 py-10 text-bg sm:px-10 sm:py-12">
          <h2 id="never-title" className="text-[28px] font-bold tracking-tight sm:text-[34px]">
            What PawPilot will never do
          </h2>
          <dl className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-2">
            {nevers.map(([t, d]) => (
              <div key={t} className="border-l-2 border-primary pl-4">
                <dt className="text-lg font-semibold">{t}</dt>
                <dd className="mt-1 text-[15px] leading-6 opacity-80">{d}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-8 text-sm opacity-75">
            If your pet may be having an emergency, contact your veterinarian or an emergency animal
            hospital right away.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-16 text-center sm:px-8">
        <h2 className="text-[28px] font-bold tracking-tight text-ink">Start with one pet, free.</h2>
        <p className="mx-auto mt-2 max-w-[48ch] text-[17px] text-muted">
          No card needed. Upgrade later if you want more pets or shared care.
        </p>
        <ButtonLink href="/sign-up" size="lg" className="mt-6">
          Create your free account
        </ButtonLink>
      </section>
    </>
  );
}
