"use client";

/**
 * The owner's availability tools, shared by add-a-car (step 4) and the car's
 * calendar page.
 *
 *   WeekdayPicker        which days of the week the car can be rented
 *   AvailabilityCalendar a month grid: tap a day to block or unblock it
 *   NoticeSelect         how long before pickup a request must arrive
 *
 * Days are Kigali calendar days, keyed "2026-12-24" (lib/booking/weekdays).
 * Booked days can't be blocked. Days on a weekday the owner has closed are
 * shown as closed rather than as blocks: they follow the weekly pattern.
 */

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import {
  EVERY_DAY, WEEKENDS, WEEKDAYS_ONLY, WEEK_ORDER,
  dayKey, isOpenWeekday, weekdayName, weekdayOfKey,
} from "@/lib/booking/weekdays";
import { NOTICE_OPTIONS } from "@/lib/booking/notice";

// ── Weekday picker ──────────────────────────────────────────────────────────

export function WeekdayPicker({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (mask: number) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("calendar");
  const locale = useLocale();
  const presets = [
    { mask: EVERY_DAY, label: t("everyDay") },
    { mask: WEEKENDS, label: t("weekendsOnly") },
    { mask: WEEKDAYS_ONLY, label: t("weekdaysOnly") },
  ];

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {WEEK_ORDER.map((d) => {
          const on = isOpenWeekday(value, d);
          return (
            <button
              key={d}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              onClick={() => {
                const next = value ^ (1 << d);
                if (next !== 0) onChange(next); // at least one day stays open
              }}
              className={`min-w-[3.25rem] rounded-full border-2 px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                on ? "border-brand bg-brand text-white" : "border-sand-dark bg-white text-ink-soft hover:border-sand-darker"
              }`}
            >
              {weekdayName(d, locale, "short")}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {presets.map((p) => (
          <button
            key={p.mask}
            type="button"
            disabled={disabled}
            onClick={() => onChange(p.mask)}
            className={`font-semibold underline-offset-2 hover:underline ${value === p.mask ? "text-brand" : "text-ink-soft"}`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Month calendar ──────────────────────────────────────────────────────────

export interface BookedDay {
  /** Name shown on the first day of a trip, e.g. "Patrick M." */
  label?: string;
}

export function AvailabilityCalendar({
  openWeekdays,
  blocked,
  booked = {},
  onToggle,
  large = false,
}: {
  openWeekdays: number;
  /** Blocked day keys. */
  blocked: Set<string>;
  /** Booked day keys → what to show on them. */
  booked?: Record<string, BookedDay>;
  /** Block (true) or unblock (false) a day. May be async; errors are shown. */
  onToggle: (day: string, block: boolean) => void | Promise<void>;
  /** The full-page calendar: taller cells with names in them. */
  large?: boolean;
}) {
  const t = useTranslations("calendar");
  const locale = useLocale();
  const today = dayKey(new Date());
  const [month, setMonth] = useState(today.slice(0, 7)); // "2026-12"
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1, 12)).getUTCDay();
  const lead = (firstWeekday + 6) % 7; // Monday-first grid
  const keys = Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);

  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const canGoBack = month > today.slice(0, 7);
  const monthName = new Intl.DateTimeFormat(locale === "rw" ? "rw-RW" : "en-GB", {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));

  async function toggle(day: string, block: boolean) {
    setBusy(day);
    setError(null);
    try {
      await onToggle(day, block);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("saveFailed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-base font-bold text-ink">{monthName}</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => shift(-1)} disabled={!canGoBack} aria-label={t("previousMonth")} className="btn btn-secondary btn-sm disabled:opacity-40">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" onClick={() => shift(1)} aria-label={t("nextMonth")} className="btn btn-secondary btn-sm">
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {WEEK_ORDER.map((d) => (
          <div key={d} className="pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
            {weekdayName(d, locale, "short")}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => <div key={`lead-${i}`} />)}
        {keys.map((k) => {
          const n = Number(k.slice(8));
          const past = k < today;
          const isBooked = k in booked;
          const isBlocked = blocked.has(k);
          const closed = !isOpenWeekday(openWeekdays, weekdayOfKey(k));
          const canToggle = !past && !isBooked && !closed;

          const tone = isBooked
            ? "border-brand/20 bg-brand-wash text-brand"
            : isBlocked
              ? "border-sand-darker bg-sand-dark text-ink-soft"
              : closed
                ? "border-dashed border-sand-darker bg-bone text-ink-faint"
                : "border-sand-darker bg-white text-ink hover:border-brand";

          const note = isBooked
            ? booked[k].label
            : isBlocked
              ? t("blocked")
              : closed
                ? t("closed")
                : undefined;

          return (
            <button
              key={k}
              type="button"
              disabled={!canToggle || busy !== null}
              onClick={() => toggle(k, !isBlocked)}
              aria-pressed={isBlocked}
              aria-label={`${n} ${monthName}${note ? `, ${note}` : ""}`}
              className={`relative flex flex-col rounded-xl border text-left transition-colors ${
                large ? "min-h-[4.5rem] p-2.5" : "h-11 items-center justify-center"
              } ${tone} ${past ? "opacity-40" : ""} disabled:cursor-default`}
            >
              <span className={`text-sm font-semibold ${isBlocked && !large ? "line-through" : ""}`}>{n}</span>
              {large && note && <span className="mt-1 truncate text-xs">{note}</span>}
              {busy === k && <Loader2 className="absolute right-1.5 top-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft">
        <Legend className="border-brand/20 bg-brand-wash" label={t("legendBooked")} />
        <Legend className="border-sand-darker bg-sand-dark" label={t("legendBlocked")} />
        <Legend className="border-dashed border-sand-dark bg-bone" label={t("legendClosed")} />
        <Legend className="border-sand-darker bg-white" label={t("legendAvailable")} />
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-3.5 w-3.5 rounded border ${className}`} aria-hidden />
      {label}
    </span>
  );
}

// ── Notice needed ───────────────────────────────────────────────────────────

/** "Notice you need": how long before pickup a request must arrive. */
export function NoticeSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: number;
  onChange: (hours: number) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("calendar");
  const label = (h: number) =>
    h === 0 ? t("noticeNone") : h < 24 ? t("noticeHours", { count: h }) : t("noticeDays", { count: h / 24 });
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="input w-full"
    >
      {NOTICE_OPTIONS.map((h) => (
        <option key={h} value={h}>{label(h)}</option>
      ))}
    </select>
  );
}
