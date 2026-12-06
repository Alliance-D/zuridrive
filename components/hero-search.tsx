"use client";

// =============================================================================
// ZuriDrive — Hero Search
// The white search bar in the home hero: where, pick-up, return, Search.
// On submit it goes to /cars with the choices as query params.
// =============================================================================

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { MapPin, Calendar, Search } from "lucide-react";

export interface Neighborhood {
  id: string;
  name: string;
}

/**
 * Pickup points are rows with ids, so "where" is a picker of real
 * neighbourhoods, and /cars filters on the id.
 */
export default function HeroSearch({
  neighborhoods = [],
}: {
  neighborhoods?: Neighborhood[];
}) {
  const t = useTranslations("home");
  const router = useRouter();
  const [location, setLocation] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const today = new Date().toISOString().split("T")[0];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (location) params.set("location", location);
    if (startDate) params.set("from", startDate);
    if (endDate) params.set("to", endDate);
    const qs = params.toString();
    // The router from @/i18n/navigation adds the locale itself.
    router.push(qs ? `/cars?${qs}` : "/cars");
  };

  return (
    <form
      onSubmit={handleSearch}
      className="hero-search-grid grid w-full grid-cols-[1fr_1fr_1fr_auto] items-center gap-1 rounded-[1.75rem] border border-sand-dark bg-white p-2 shadow-[var(--shadow-md)]"
    >
      <Field icon={<MapPin size={18} />} label={t("where")} htmlFor="hero-where">
        <select
          id="hero-where"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className="w-full cursor-pointer appearance-none border-0 bg-transparent bg-none p-0 text-[15px] font-semibold text-ink outline-none focus:ring-0"
        >
          <option value="">{t("anyArea")}</option>
          {neighborhoods.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name}
            </option>
          ))}
        </select>
      </Field>

      <Field icon={<Calendar size={18} />} label={t("pickUp")} htmlFor="hero-start-date" divider>
        <input
          id="hero-start-date"
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          min={today}
          className="w-full border-0 bg-transparent p-0 text-[15px] font-semibold text-ink outline-none focus:ring-0"
        />
      </Field>

      <Field icon={<Calendar size={18} />} label={t("return")} htmlFor="hero-end-date" divider>
        <input
          id="hero-end-date"
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          min={startDate || today}
          className="w-full border-0 bg-transparent p-0 text-[15px] font-semibold text-ink outline-none focus:ring-0"
        />
      </Field>

      <button type="submit" className="btn btn-primary h-12 px-6">
        <Search size={17} aria-hidden className="sm:hidden" />
        <span>{t("search")}</span>
      </button>
    </form>
  );
}

function Field({
  icon,
  label,
  htmlFor,
  divider,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  htmlFor: string;
  divider?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flex min-w-0 items-center gap-2 rounded-2xl px-3 py-1.5 transition-colors focus-within:bg-bone ${
        divider ? "sm:border-l sm:border-sand-dark sm:rounded-none" : ""
      }`}
    >
      <span className="shrink-0 text-ink-soft">{icon}</span>
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="block text-xs font-medium leading-4 text-ink-soft">
          {label}
        </label>
        {children}
      </div>
    </div>
  );
}
