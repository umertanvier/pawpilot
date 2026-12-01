import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { HELP_ARTICLES, helpArticle } from '@pawpilot/shared';

export function generateStaticParams() {
  return HELP_ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const a = helpArticle((await params).slug);
  return a
    ? { title: a.title, description: a.summary, alternates: { canonical: `/help/${a.slug}` } }
    : {};
}

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const a = helpArticle((await params).slug);
  if (!a) notFound();
  const i = HELP_ARTICLES.findIndex((x) => x.slug === a.slug);
  const next = HELP_ARTICLES[(i + 1) % HELP_ARTICLES.length]!;
  return (
    <article className="mx-auto max-w-2xl px-4 pt-8 sm:px-8">
      <Link href="/help" className="text-[15px] font-semibold text-primary-strong">
        ← Help center
      </Link>
      <h1 className="mt-4 text-[34px] font-extrabold leading-tight tracking-tight text-ink">
        {a.title}
      </h1>
      <p className="mt-2 text-[17px] text-muted">{a.summary}</p>
      <div className="mt-8 flex flex-col gap-6">
        {a.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="text-xl font-bold tracking-tight text-ink">{s.heading}</h2>
            <p className="mt-2 text-[17px] leading-7 text-ink">{s.body}</p>
          </section>
        ))}
      </div>
      <nav
        aria-label="More help"
        className="mt-10 flex flex-wrap justify-between gap-3 border-t border-line pt-5 text-[15px]"
      >
        <Link href={`/help/${next.slug}`} className="font-semibold text-primary-strong underline">
          Next: {next.title}
        </Link>
        <Link href="/support" className="font-semibold text-primary-strong underline">
          Contact support
        </Link>
      </nav>
    </article>
  );
}
