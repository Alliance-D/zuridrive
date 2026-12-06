"use client";

/**
 * The searchable question list on /help. The answers are rendered on the
 * server (some carry links and bold text) and passed in with a plain-text copy
 * that the search matches against.
 *
 * `between` is whatever sits between the search box and the list: the topic
 * cards, which are server-rendered because they carry icons.
 */

import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

export interface HelpItem {
  q: string;
  a: React.ReactNode;
  /** The answer as plain text, for search. */
  text: string;
}

export interface HelpSection {
  id: string;
  title: string;
  items: HelpItem[];
}

export default function HelpCentre({
  title,
  placeholder,
  noResults,
  sections,
  between,
}: {
  title: string;
  placeholder: string;
  noResults: string;
  sections: HelpSection[];
  between: React.ReactNode;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const shown = useMemo(() => {
    if (!q) return sections;
    return sections
      .map((s) => ({
        ...s,
        items: s.items.filter(
          (i) => i.q.toLowerCase().includes(q) || i.text.toLowerCase().includes(q),
        ),
      }))
      .filter((s) => s.items.length > 0);
  }, [q, sections]);

  return (
    <>
      <section className="bg-brand-wash pb-14 pt-[calc(var(--nav-height)_+_3.5rem)]">
        <div className="container text-center">
          <h1 className="font-display text-[clamp(2.25rem,5vw,3.25rem)] font-bold leading-[1.1] tracking-[-0.02em] text-ink">
            {title}
          </h1>
          <label className="mx-auto mt-7 flex max-w-[560px] items-center gap-3 rounded-full border border-sand-dark bg-white px-5 py-3 shadow-[var(--shadow-sm)] focus-within:border-brand">
            <Search size={18} className="shrink-0 text-ink-soft" aria-hidden />
            <span className="sr-only">{placeholder}</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              className="w-full border-0 bg-transparent p-0 text-[15px] text-ink outline-none placeholder:text-ink-soft focus:ring-0"
            />
          </label>
        </div>
      </section>

      {!q && between}

      <section className="py-12">
        <div className="container max-w-[960px]">
          {shown.length === 0 && (
            <p className="rounded-[1.25rem] border border-sand-dark bg-white p-6 text-center text-ink-soft">
              {noResults}
            </p>
          )}
          {shown.map((s) => (
            <div key={s.id} id={s.id} className="mb-10 scroll-mt-24">
              <h2 className="mb-4 font-display text-2xl font-bold text-ink">{s.title}</h2>
              <div className="overflow-hidden rounded-[1.25rem] border border-sand-dark bg-white">
                {s.items.map((item, i) => (
                  <details
                    key={item.q}
                    open={q ? true : undefined}
                    className={`group ${i > 0 ? "border-t border-sand-dark" : ""}`}
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[15px] font-semibold text-ink hover:bg-bone [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <ChevronDown
                        size={18}
                        className="shrink-0 text-ink-soft transition-transform group-open:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    <div className="px-5 pb-5 text-[15px] leading-[1.65] text-ink-soft [&_a]:font-semibold [&_a]:text-brand [&_strong]:text-ink">
                      {item.a}
                    </div>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
