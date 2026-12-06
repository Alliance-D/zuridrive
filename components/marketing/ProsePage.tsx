// =============================================================================
// ZuriDrive — Prose page shell
//
// Shared chrome for the long-form pages: legal, about, contact, cookies.
// A title block, then the clauses. When a page has three or more titled
// clauses, an "On this page" list is built from them and sits beside the text
// on wide screens, so a reader can jump to the part they came for.
// =============================================================================

import { Children, isValidElement, type ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";

export default async function ProsePage({
  eyebrow,
  title,
  intro,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  intro?: string;
  /** Human-readable date this text last changed. */
  updated?: string;
  children: ReactNode;
}) {
  const t = await getTranslations("prose");

  // Read the clauses' own props to build the contents list.
  const toc = Children.toArray(children)
    .filter(isValidElement)
    .filter((el) => el.type === Clause)
    .map((el) => el.props as ClauseProps)
    .map((p) => ({ id: clauseId(p), n: p.n, title: p.title }))
    .filter((c): c is { id: string; n: number | undefined; title: string } => !!c.id);
  const withToc = toc.length >= 3;

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />

      <div className="container pb-20 pt-[calc(var(--nav-height)_+_3rem)]">
        <div
          className={
            withToc
              ? "grid gap-10 lg:grid-cols-[240px_minmax(0,760px)] lg:justify-center"
              : "mx-auto max-w-[760px]"
          }
        >
          {withToc && (
            <nav aria-label={t("onThisPage")} className="hidden lg:block">
              <div className="sticky top-[calc(var(--nav-height)_+_1.5rem)] rounded-[1.25rem] border border-sand-dark bg-white p-5">
                <p className="mb-3 text-xs font-bold uppercase tracking-[0.06em] text-ink-soft">
                  {t("onThisPage")}
                </p>
                <ol className="flex flex-col gap-2 text-sm">
                  {toc.map((c) => (
                    <li key={c.id}>
                      <a href={`#${c.id}`} className="text-ink-soft no-underline hover:text-brand">
                        {c.n !== undefined && `${c.n}. `}
                        {c.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            </nav>
          )}

          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.06em] text-brand">{eyebrow}</p>
            <h1 className="font-display text-[clamp(2.25rem,5vw,3rem)] font-bold leading-[1.1] tracking-[-0.02em] text-ink">
              {title}
            </h1>
            {updated && (
              <p className="mt-3 inline-block rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent-ink">
                {t("lastUpdated", { date: updated })}
              </p>
            )}
            {intro && (
              <p className="mt-5 text-[17px] leading-7 text-ink-soft">{intro}</p>
            )}
            <div className="prose-page mt-10">{children}</div>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}

interface ClauseProps {
  id?: string;
  n?: number;
  title: string;
  children: ReactNode;
}

/** Clauses with a number get a stable anchor even without an explicit id. */
function clauseId({ id, n }: ClauseProps): string | undefined {
  return id ?? (n !== undefined ? `s${n}` : undefined);
}

/** A numbered section within a prose page. */
export function Clause(props: ClauseProps) {
  const { n, title, children } = props;
  return (
    <section id={clauseId(props)} className="mb-10 scroll-mt-24">
      <h2 className="mb-3 font-display text-2xl font-bold tracking-[-0.01em] text-ink">
        {n !== undefined && `${n}. `}
        {title}
      </h2>
      <div className="text-base leading-[1.7] text-ink-soft">{children}</div>
    </section>
  );
}
