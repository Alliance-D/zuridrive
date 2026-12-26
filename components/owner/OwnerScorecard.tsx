/**
 * The owner's scorecard on their dashboard (lib/owner-score.ts): their score,
 * what it is made of, and the one thing most worth improving. Private to the
 * owner; renters only ever see a badge.
 */
import { getTranslations } from "next-intl/server";
import { Gauge, Lightbulb } from "lucide-react";
import type { OwnerTier, Prisma } from "@prisma/client";
import { readBreakdown, WEIGHTS, type ScorePart, type PartResult } from "@/lib/owner-score";
import { OwnerTierBadge } from "@/components/owner/OwnerTierBadge";

const PART_ORDER: ScorePart[] = ["reviews", "speed", "completion", "responseRate", "acceptance", "photos"];

export default async function OwnerScorecard({
  locale,
  score,
  breakdown,
  tier,
}: {
  locale: string;
  score: number | null;
  breakdown: Prisma.JsonValue | null;
  tier: OwnerTier;
}) {
  const t = await getTranslations({ locale, namespace: "ownerScore" });
  const tTier = await getTranslations({ locale, namespace: "ownerTier" });
  const data = readBreakdown(breakdown);

  function valueText(part: ScorePart, p: PartResult): string {
    if (p.value === null || p.basedOn === 0) return t("noDataYet");
    switch (part) {
      case "speed":
        return p.value < 60
          ? t("valueMinutes", { minutes: Math.round(p.value) })
          : t("valueHours", { hours: Math.round(p.value / 60) });
      case "reviews":
        return t("valueStars", { stars: p.value.toFixed(1), count: p.basedOn });
      default:
        return t(`value_${part}`, { percent: Math.round(p.value) });
    }
  }

  return (
    <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink">
          <Gauge className="h-5 w-5 text-brand" aria-hidden />
          {t("title")}
        </h2>
        <OwnerTierBadge
          tier={tier}
          labels={{ top: tTier("top"), rising: tTier("rising") }}
          className="shadow-none"
        />
      </div>
      <p className="mb-4 text-sm text-ink-soft">{t("intro")}</p>

      {score === null || !data ? (
        <p className="rounded-xl bg-bone px-4 py-6 text-sm text-ink-soft">{t("notYet")}</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-[auto_minmax(0,1fr)]">
          <div className="flex flex-col items-start justify-center rounded-xl bg-brand-wash px-5 py-4">
            <span className="font-display text-[40px] font-bold leading-none text-brand">
              {Math.round(score)}
            </span>
            <span className="mt-1 text-xs font-semibold text-ink-soft">{t("outOf100")}</span>
          </div>

          <ul className="flex flex-col gap-2.5">
            {PART_ORDER.map((part) => {
              const p = data.parts[part];
              if (!p) return null;
              return (
                <li key={part}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold text-ink">
                      {t(`part_${part}`)}{" "}
                      <span className="font-normal text-ink-faint">
                        {t("weight", { percent: Math.round(WEIGHTS[part] * 100) })}
                      </span>
                    </span>
                    <span className="shrink-0 text-ink-soft">{valueText(part, p)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round(p.score)}%` }} />
                  </div>
                </li>
              );
            })}
            <li>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-ink">
                  {t("part_cleanRecord")}{" "}
                  <span className="font-normal text-ink-faint">{t("weight", { percent: 5 })}</span>
                </span>
                <span className={`shrink-0 ${data.penalty > 0 ? "font-semibold text-danger" : "text-ink-soft"}`}>
                  {data.penalty > 0 ? t("penalty", { points: data.penalty }) : t("value_cleanRecord")}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand">
                <div className="h-full rounded-full bg-brand" style={{ width: data.penalty > 0 ? "0%" : "100%" }} />
              </div>
            </li>
          </ul>
        </div>
      )}

      {data && (
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-accent/10 p-3">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" aria-hidden />
          <p className="text-sm text-ink">{t(`tip_${data.tip}`)}</p>
        </div>
      )}

      <p className="mt-3 text-xs text-ink-soft">{t("badgesExplained")}</p>
    </section>
  );
}
