"use client";

/**
 * A rough monthly figure for an owner: their own daily price times the days
 * they make the car available.
 *
 * Deliberately simple and honest. It is the rental before the booking fee,
 * which depends on the owner's plan, and before their own running costs. The
 * starting price is the middle of what cars on ZuriDrive actually list for,
 * not a number picked to look good.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatMoney } from "@/lib/currency";

const DAY_OPTIONS = [4, 8, 12, 16, 20];

export default function EarningsEstimate({ typicalRate }: { typicalRate: number }) {
  const t = useTranslations("home");
  const [rate, setRate] = useState(typicalRate);
  const [days, setDays] = useState(12);
  const total = Math.max(0, rate) * days;

  return (
    <div className="w-full rounded-[1.25rem] bg-white p-6 text-ink shadow-[var(--shadow-lg)]">
      <p className="mb-4 text-base font-bold">{t("estimateTitle")}</p>

      <label htmlFor="est-rate" className="mb-1.5 block text-xs font-medium text-ink-soft">
        {t("estimateRate")}
      </label>
      <input
        id="est-rate"
        type="number"
        inputMode="numeric"
        min={0}
        step={1000}
        value={rate}
        onChange={(e) => setRate(Number(e.target.value) || 0)}
        className="input mb-4"
      />

      <label htmlFor="est-days" className="mb-1.5 block text-xs font-medium text-ink-soft">
        {t("estimateDays")}
      </label>
      <select
        id="est-days"
        value={days}
        onChange={(e) => setDays(Number(e.target.value))}
        className="input mb-4 cursor-pointer"
      >
        {DAY_OPTIONS.map((d) => (
          <option key={d} value={d}>
            {t("estimateDaysOption", { count: d })}
          </option>
        ))}
      </select>

      <div className="rounded-2xl bg-brand-wash px-4 py-3.5">
        <p className="text-xs font-medium text-brand">{t("estimateResultLabel")}</p>
        <p className="mt-0.5 text-[26px] font-bold leading-8 text-brand" aria-live="polite">
          {t("estimatePerMonth", { amount: formatMoney(total) })}
        </p>
        <p className="mt-1 text-xs leading-4 text-ink-soft">{t("estimateNote")}</p>
      </div>
    </div>
  );
}
