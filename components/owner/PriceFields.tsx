"use client";

/**
 * The three rental prices, as an owner sets them: all per day.
 *
 *   Daily    1–6 days            in Kigali / outside Kigali
 *   Weekly   7–29 days, per day  in Kigali / outside Kigali
 *   Monthly  30+ days, per day   one price, anywhere in Rwanda
 *
 * Owners think "40k a day, 35k a day if they keep it a week". Entering per-day
 * prices keeps that, and avoids odd figures like 250,000 ÷ 7 = 35,714. The
 * database still stores week and month totals (per day × 7, × 30); the
 * conversion lives here and in toPerDay below, nowhere else.
 *
 * Shared by add-a-car (step 3) and the car's edit page.
 */

import { useTranslations } from "next-intl";
import { currencyCode, formatMoney } from "@/lib/currency";
import { AlertTriangle } from "lucide-react";

export interface PerDayPrices {
  dayInCity: string;
  dayOutsideCity: string;
  weekInCity: string;
  weekOutsideCity: string;
  month: string;
}

/** Stored totals → the per-day prices an owner edits. */
export function toPerDay(p: {
  perDayInCity: number;
  perDayOutsideCity: number;
  perWeekInCity: number;
  perWeekOutsideCity: number;
  perMonth: number;
}): PerDayPrices {
  const s = (n: number) => (n > 0 ? String(n) : "");
  return {
    dayInCity: s(p.perDayInCity),
    dayOutsideCity: s(p.perDayOutsideCity),
    weekInCity: s(Math.round(p.perWeekInCity / 7)),
    weekOutsideCity: s(Math.round(p.perWeekOutsideCity / 7)),
    month: s(Math.round(p.perMonth / 30)),
  };
}

/** Per-day prices → the totals the database and pricing engine store. */
export function toStored(p: PerDayPrices) {
  const n = (v: string) => Number(v) || 0;
  return {
    perDayInCity: n(p.dayInCity),
    perDayOutsideCity: n(p.dayOutsideCity),
    perWeekInCity: n(p.weekInCity) * 7,
    perWeekOutsideCity: n(p.weekOutsideCity) * 7,
    perMonth: n(p.month) * 30,
  };
}

export default function PriceFields({
  value,
  onChange,
  errors = {},
}: {
  value: PerDayPrices;
  onChange: (key: keyof PerDayPrices, v: string) => void;
  errors?: Partial<Record<keyof PerDayPrices, string>>;
}) {
  const t = useTranslations("carForm");
  const n = (k: keyof PerDayPrices) => Number(value[k]) || 0;

  /** "= RWF 245,000 a week · 13% less than daily" */
  function hint(perDay: number, daily: number, times: 7 | 30) {
    if (perDay <= 0) return t(times === 7 ? "weeklyPerDayHint" : "monthlyPerDayHint");
    const total = t(times === 7 ? "equalsWeek" : "equalsMonth", { amount: formatMoney(perDay * times) });
    if (daily > 0 && perDay < daily) {
      return `${total} · ${t("lessThanDaily", { pct: Math.round(((daily - perDay) / daily) * 100) })}`;
    }
    return total;
  }

  // Longer trips normally cost less per day. That may be on purpose, so say
  // so without blocking.
  const dearer =
    (n("weekInCity") > n("dayInCity") && n("dayInCity") > 0) ||
    (n("weekOutsideCity") > n("dayOutsideCity") && n("dayOutsideCity") > 0) ||
    (n("month") > n("weekInCity") && n("weekInCity") > 0);

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="text-base font-bold text-ink">{t("dailyGroup")}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <PriceInput label={t("inKigali")} value={value.dayInCity} onChange={(v) => onChange("dayInCity", v)} error={errors.dayInCity} />
          <PriceInput label={t("outsideKigali")} value={value.dayOutsideCity} onChange={(v) => onChange("dayOutsideCity", v)} error={errors.dayOutsideCity} />
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-base font-bold text-ink">{t("weeklyGroup")}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <PriceInput label={t("inKigali")} value={value.weekInCity} onChange={(v) => onChange("weekInCity", v)} error={errors.weekInCity}
            hint={hint(n("weekInCity"), n("dayInCity"), 7)} />
          <PriceInput label={t("outsideKigali")} value={value.weekOutsideCity} onChange={(v) => onChange("weekOutsideCity", v)} error={errors.weekOutsideCity}
            hint={hint(n("weekOutsideCity"), n("dayOutsideCity"), 7)} />
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-base font-bold text-ink">{t("monthlyGroup")}</legend>
        <div className="mt-2 sm:max-w-[50%] sm:pr-1.5">
          <PriceInput label={t("anywhereInRwanda")} value={value.month} onChange={(v) => onChange("month", v)} error={errors.month}
            hint={hint(n("month"), n("dayInCity"), 30)} />
        </div>
      </fieldset>

      <p className="text-sm text-ink-soft">{t("pricesExplainer")}</p>

      {dearer && (
        <p className="flex items-start gap-2 rounded-lg bg-accent/15 px-3 py-2 text-sm text-accent-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {t("rxDearer")}
        </p>
      )}
    </div>
  );
}

function PriceInput({
  label, value, onChange, error, hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
}) {
  const t = useTranslations("carForm");
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-ink">{label}</span>
      <span className="relative block">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-soft">{currencyCode}</span>
        <input
          className={`input w-full !pl-14 !pr-16 ${error ? "!border-danger" : ""}`}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))}
          inputMode="numeric"
          placeholder="0"
        />
        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-soft">{t("slashDay")}</span>
      </span>
      {error ? (
        <span className="mt-1 block text-xs text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-ink-soft">{hint}</span>
      ) : null}
    </label>
  );
}
