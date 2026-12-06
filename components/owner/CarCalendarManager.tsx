"use client";

/**
 * The car calendar page's interactive part: open weekdays, shortest trip, and
 * the month grid. Each change saves straight away.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Loader2 } from "lucide-react";
import { AvailabilityCalendar, NoticeSelect, WeekdayPicker, type BookedDay } from "./AvailabilityCalendar";

export default function CarCalendarManager({
  carId,
  initialWeekdays,
  initialMinDays,
  initialNotice,
  initialBlocked,
  booked,
}: {
  carId: string;
  initialWeekdays: number;
  initialMinDays: number;
  initialNotice: number;
  initialBlocked: string[];
  booked: Record<string, BookedDay>;
}) {
  const t = useTranslations("calendar");
  const [weekdays, setWeekdays] = useState(initialWeekdays);
  const [minDays, setMinDays] = useState(String(initialMinDays));
  const [notice, setNotice] = useState(initialNotice);
  const [blocked, setBlocked] = useState(() => new Set(initialBlocked));
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function saveSettings(body: { availableWeekdays?: number; minBookingDays?: number; minNoticeHours?: number }) {
    setStatus("saving");
    setError(null);
    const res = await fetch(`/api/cars/${carId}/availability`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus("error");
      setError(data.error ?? t("saveFailed"));
      return false;
    }
    setStatus("saved");
    return true;
  }

  async function changeWeekdays(mask: number) {
    const before = weekdays;
    setWeekdays(mask);
    if (!(await saveSettings({ availableWeekdays: mask }))) setWeekdays(before);
  }

  async function changeNotice(hours: number) {
    const before = notice;
    setNotice(hours);
    if (!(await saveSettings({ minNoticeHours: hours }))) setNotice(before);
  }

  async function commitMinDays() {
    const n = Number(minDays);
    if (!Number.isInteger(n) || n < 1 || n > 90) {
      setStatus("error");
      setError(t("minDaysInvalid"));
      return;
    }
    if (n !== initialMinDays) await saveSettings({ minBookingDays: n });
  }

  async function toggle(day: string, block: boolean) {
    const res = await fetch(`/api/cars/${carId}/availability`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ day, blocked: block }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t("saveFailed"));
    setBlocked((prev) => {
      const next = new Set(prev);
      if (block) next.add(day);
      else next.delete(day);
      return next;
    });
  }

  return (
    <div className="space-y-5">
      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_200px_200px]">
          <div>
            <h2 className="text-base font-bold text-ink">{t("openDaysTitle")}</h2>
            <p className="mb-3 mt-0.5 text-sm text-ink-soft">{t("openDaysBody")}</p>
            <WeekdayPicker value={weekdays} onChange={changeWeekdays} disabled={status === "saving"} />
          </div>
          <div>
            <label htmlFor="min-days" className="text-base font-bold text-ink">{t("shortestTrip")}</label>
            <p className="mb-3 mt-0.5 text-sm text-ink-soft">{t("shortestTripBody")}</p>
            <input
              id="min-days"
              inputMode="numeric"
              value={minDays}
              onChange={(e) => setMinDays(e.target.value.replace(/\D/g, ""))}
              onBlur={commitMinDays}
              className="input w-full"
            />
          </div>
          <div>
            <label htmlFor="notice" className="text-base font-bold text-ink">{t("noticeTitle")}</label>
            <p className="mb-3 mt-0.5 text-sm text-ink-soft">{t("noticeBody")}</p>
            <NoticeSelect id="notice" value={notice} onChange={changeNotice} disabled={status === "saving"} />
          </div>
        </div>
        <p className="mt-3 flex h-5 items-center gap-1.5 text-sm" aria-live="polite">
          {status === "saving" && <><Loader2 className="h-3.5 w-3.5 animate-spin text-ink-soft" aria-hidden /><span className="text-ink-soft">{t("saving")}</span></>}
          {status === "saved" && <><Check className="h-3.5 w-3.5 text-brand" aria-hidden /><span className="text-brand">{t("saved")}</span></>}
          {status === "error" && <span className="text-danger">{error}</span>}
        </p>
      </section>

      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        <AvailabilityCalendar
          large
          openWeekdays={weekdays}
          blocked={blocked}
          booked={booked}
          onToggle={toggle}
        />
      </section>
    </div>
  );
}
