"use client";

/**
 * Day and month names in the reader's language.
 *
 * Browsers have no Kinyarwanda date data, so Intl.DateTimeFormat("rw-RW")
 * quietly falls back to English. The names live in messages/*.json instead,
 * where they are translated and reviewed like every other string. Each key is
 * written out in full so check:messages can verify it.
 */

import { useTranslations } from "next-intl";

export function useDayNames() {
  const t = useTranslations("days");

  // Indexed by getDay(): 0 = Sunday.
  const long = [
    t("sunday"), t("monday"), t("tuesday"), t("wednesday"), t("thursday"), t("friday"), t("saturday"),
  ];
  const short = [t("sun"), t("mon"), t("tue"), t("wed"), t("thu"), t("fri"), t("sat")];
  // Indexed by getMonth(): 0 = January.
  const months = [
    t("january"), t("february"), t("march"), t("april"), t("may"), t("june"),
    t("july"), t("august"), t("september"), t("october"), t("november"), t("december"),
  ];

  return {
    weekday: (day: number, style: "long" | "short" = "long") => (style === "short" ? short : long)[day],
    monthYear: (monthIndex: number, year: number) => t("monthYear", { month: months[monthIndex], year: String(year) }),
    /** "Sat 12 December" for a day key like "2026-12-12". */
    date: (key: string, style: "long" | "short" = "short") => {
      const [y, m, d] = key.split("-").map(Number);
      const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
      return t("dayMonth", { weekday: (style === "short" ? short : long)[weekday], day: String(d), month: months[m - 1] });
    },
  };
}
