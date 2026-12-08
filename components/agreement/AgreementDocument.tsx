"use client";

/**
 * The rental agreement on screen: the preview in the booking wizard, the
 * owner's "see what renters see", and the copy kept with a booking. The text
 * comes from lib/agreement-template.ts, so all three say the same thing.
 */

import { useLocale, useTranslations } from "next-intl";
import { FileText } from "lucide-react";
import { formatMoney } from "@/lib/currency";
import {
  AGREEMENT_VERSION,
  agreementDate,
  agreementSections,
  type AgreementFacts,
  type AgreementSection,
  type OwnerTerms,
} from "@/lib/agreement-template";

export interface RenderedAgreement {
  title: string;
  intro: string;
  sections: AgreementSection[];
}

/** The agreement for these facts, in the page's language. For previews. */
export function useAgreement(
  facts: AgreementFacts,
  terms: OwnerTerms,
  opts: { showPlate?: boolean; acceptedAt?: string | null; confirmedAt?: string | null } = {},
): RenderedAgreement {
  const locale = useLocale();
  const tv = useTranslations(`agreement.${AGREEMENT_VERSION}`);
  const te = useTranslations("enum");
  // Keys are checked by the template's own test, not by check:messages.
  const tpl = (key: string, values?: Record<string, string | number>) => tv(key as never, values as never);
  return {
    title: tpl("title"),
    intro: facts.reference ? tpl("intro", { reference: facts.reference }) : tpl("introDraft"),
    sections: agreementSections(facts, terms, {
      t: tpl,
      tEnum: (key) => te(key as never),
      money: formatMoney,
      date: agreementDate(locale === "rw" ? "rw" : "en-GB"),
      showPlate: opts.showPlate ?? false,
      acceptedAt: opts.acceptedAt ?? null,
      confirmedAt: opts.confirmedAt ?? null,
    }),
  };
}

export function AgreementBody({ agreement, lang }: { agreement: RenderedAgreement; lang?: string }) {
  const t = useTranslations("agreement.ui");
  return (
    <article lang={lang} className="text-[15px] leading-6 text-ink">
      <h2 className="mb-2 font-display text-2xl font-bold">{agreement.title}</h2>
      <p className="mb-6 text-ink-soft">{agreement.intro}</p>
      <div className="flex flex-col gap-5">
        {agreement.sections.map((s) => (
          <section key={s.title} className="break-inside-avoid">
            <h3 className="mb-1.5 text-base font-bold">{s.title}</h3>
            <div className="flex flex-col gap-1.5">
              {s.lines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
            {s.clauses && (
              <blockquote className="mt-2 whitespace-pre-line rounded-xl border-l-4 border-brand bg-bone px-4 py-3">
                {s.clauses}
              </blockquote>
            )}
            {s.pdf && (
              <a
                href={s.pdf.url}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline print:hidden"
              >
                <FileText size={15} aria-hidden /> {t("ownerPdfLink")}
              </a>
            )}
          </section>
        ))}
      </div>
    </article>
  );
}

/** Preview filled in with these facts, in the page's language. */
export function AgreementPreview(props: {
  facts: AgreementFacts;
  terms: OwnerTerms;
}) {
  const agreement = useAgreement(props.facts, props.terms);
  return <AgreementBody agreement={agreement} />;
}
