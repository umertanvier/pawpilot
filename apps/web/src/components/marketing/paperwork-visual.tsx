import { CalendarClock, Pill, Receipt } from 'lucide-react';

/**
 * Hero illustration of the core promise: one vet document becomes confirmed,
 * organized items. Purely illustrative — clearly captioned as an example.
 */
export function PaperworkVisual() {
  return (
    <figure className="relative mx-auto w-full max-w-[520px]" aria-labelledby="hero-fig-caption">
      <div className="relative grid gap-4 sm:grid-cols-[1fr_1.05fr] sm:items-center">
        {/* The paper */}
        <div className="relative -rotate-2 rounded-lg border border-line bg-surface p-5 shadow-raised sm:p-6">
          <p className="text-[13px] font-bold text-ink">Maple Street Animal Clinic</p>
          <p className="text-xs text-muted">Invoice · Patient: Biscuit</p>
          <div className="mt-4 space-y-2.5 text-xs text-ink">
            <div className="flex justify-between gap-3 rounded bg-peach/70 px-1.5 py-1">
              <span>Rabies vaccine (3 yr)</span>
              <span className="tabular">$38.00</span>
            </div>
            <div className="flex justify-between gap-3 rounded bg-lavender/80 px-1.5 py-1">
              <span>Apoquel 16 mg × 30</span>
              <span className="tabular">$71.40</span>
            </div>
            <div className="flex justify-between gap-3 px-1.5">
              <span>Exam — wellness</span>
              <span className="tabular">$62.00</span>
            </div>
            <div className="flex justify-between gap-3 px-1.5 text-muted">
              <span>Tax</span>
              <span className="tabular">$12.80</span>
            </div>
            <div className="flex justify-between gap-3 border-t border-dashed border-line px-1.5 pt-2 font-bold">
              <span>Total</span>
              <span className="tabular">$184.20</span>
            </div>
          </div>
          <p className="mt-4 rounded bg-sky/80 px-1.5 py-1 text-xs text-ink">
            Give 1 tablet by mouth twice daily with food.
          </p>
        </div>

        {/* What it becomes */}
        <ul className="space-y-3">
          {[
            {
              Icon: CalendarClock,
              tile: 'bg-peach',
              title: 'Rabies booster due',
              meta: 'Date taken from the certificate',
            },
            {
              Icon: Pill,
              tile: 'bg-lavender',
              title: 'Apoquel 16 mg, twice daily',
              meta: 'Dose kept exactly as written',
            },
            {
              Icon: Receipt,
              tile: 'bg-mint',
              title: '$184.20 added to Pet Wallet',
              meta: 'Vet visit · Biscuit',
            },
          ].map(({ Icon, tile, title, meta }) => (
            <li
              key={title}
              className="flex items-center gap-3 rounded-lg bg-surface p-3 shadow-card"
            >
              <span
                className={`grid size-10 shrink-0 place-items-center rounded-md ${tile} text-primary-strong`}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{title}</span>
                <span className="block text-xs text-muted">{meta}</span>
              </span>
            </li>
          ))}
          <li className="pl-1 text-xs font-medium text-success">
            You confirm each item before it’s saved.
          </li>
        </ul>
      </div>
      <figcaption
        id="hero-fig-caption"
        className="mt-4 text-center text-xs text-muted sm:text-left"
      >
        Example: one invoice, organized after you review it.
      </figcaption>
    </figure>
  );
}
