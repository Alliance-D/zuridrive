"use client";

/**
 * The featured cars page's interactive part: the ordered list with move and
 * remove, "Feature a car", and the featuring settings. Every change goes to
 * the server, which re-derives the featured set, then the page refreshes.
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { ArrowDown, ArrowUp, Car, Loader2, Star, X } from "lucide-react";
import { TIME_ZONE } from "@/lib/booking/weekdays";

export interface FeaturedRow {
  id: string;
  rank: number;
  name: string;
  area: string | null;
  owner: string;
  plan: string | null;
  byAdmin: boolean;
  fromPlan: boolean;
  /** End of the admin's pick, already formatted; null = no end date. */
  until: string | null;
  showing: boolean;
  onHome: boolean;
  inSearch: boolean;
}

export interface CandidateCar {
  id: string;
  label: string;
  owner: string;
}

interface Settings {
  featuredInSearch: boolean;
  featuredHomeRow: boolean;
  featuredFromPlans: boolean;
  featuredMax: number;
}

/** "2026-12-31" → end of that day in Kigali, as ISO. */
function endOfKigaliDay(day: string): string {
  const offsetProbe = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "shortOffset" })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((p) => p.type === "timeZoneName")?.value; // "GMT+2"
  const hours = Number(offsetProbe?.replace("GMT", "") || 0);
  return new Date(Date.parse(`${day}T23:59:59.000Z`) - hours * 3_600_000).toISOString();
}

export default function FeaturedCarsManager({
  rows,
  candidates,
  settings: initial,
  homeRowSize,
}: {
  rows: FeaturedRow[];
  candidates: CandidateCar[];
  settings: Settings;
  homeRowSize: number;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState(initial);
  const [maxText, setMaxText] = useState(String(initial.featuredMax));
  const [saved, setSaved] = useState(false);
  const [dialog, setDialog] = useState(false);

  async function send(key: string, url: string, method: string, body: unknown): Promise<boolean> {
    setBusy(key);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("fcFailed"));
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError(t("fcFailed"));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function saveSetting(patch: Partial<Settings>) {
    const before = settings;
    setSettings({ ...settings, ...patch });
    if (await send("settings", "/api/admin/featured", "PATCH", patch)) setSaved(true);
    else setSettings(before);
  }

  const lastRank = rows.length;

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <button type="button" className="btn btn-primary" onClick={() => setDialog(true)}>
          <Star className="h-4 w-4" aria-hidden /> {t("featureACar")}
        </button>
      </div>

      {error && <p role="alert" className="rounded-xl bg-danger-bg px-4 py-3 text-sm font-medium text-danger">{error}</p>}

      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        {rows.length === 0 ? (
          <p className="rounded-xl bg-bone px-4 py-8 text-center text-[15px] text-ink-soft">{t("fcEmpty")}</p>
        ) : (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[36rem] border-collapse text-sm">
              <thead>
                <tr className="text-left text-[11px] font-bold uppercase tracking-[0.06em] text-ink-soft">
                  {[t("fcRank"), t("fcCar"), t("fcOwner"), t("fcWhy"), t("fcUntil"), t("fcShowsOn"), ""].map((h, i) => (
                    <th key={i} className="whitespace-nowrap border-b border-sand-dark pb-2.5 pr-4">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.showing ? "" : "opacity-60"}>
                    <td className="border-b border-sand-dark py-3 pr-4 font-semibold text-ink">{r.rank}</td>
                    <td className="border-b border-sand-dark py-3 pr-4">
                      <span className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bone text-ink-soft">
                          <Car className="h-4 w-4" aria-hidden />
                        </span>
                        <span>
                          <span className="block font-semibold text-ink">{r.name}</span>
                          {r.area && <span className="text-xs text-ink-soft">{r.area}</span>}
                        </span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-ink-soft">
                      {r.owner}{r.plan ? ` · ${r.plan}` : ""}
                    </td>
                    <td className="border-b border-sand-dark py-3 pr-4 text-ink-soft">
                      {r.byAdmin && r.fromPlan
                        ? t("fcWhyBoth", { plan: r.plan ?? "" })
                        : r.byAdmin
                          ? t("fcWhyAdmin")
                          : t("fcWhyPlan", { plan: r.plan ?? "" })}
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-ink-soft">
                      {r.byAdmin ? (r.until ?? t("fcNoEnd")) : t("fcUntilPlan", { plan: r.plan ?? "" })}
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-ink-soft">
                      {!r.showing
                        ? t("fcOverLimit")
                        : [r.onHome && t("fcShowsHome"), r.inSearch && t("fcShowsSearch")].filter(Boolean).join(", ") || t("fcTagOnly")}
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 text-right">
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={t("fcMoveUp")}
                          title={t("fcMoveUp")}
                          disabled={r.rank === 1 || busy !== null}
                          onClick={() => send(`up-${r.id}`, "/api/admin/featured", "POST", { carId: r.id, direction: "up" })}
                          className="btn btn-secondary btn-sm disabled:opacity-30"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label={t("fcMoveDown")}
                          title={t("fcMoveDown")}
                          disabled={r.rank === lastRank || busy !== null}
                          onClick={() => send(`down-${r.id}`, "/api/admin/featured", "POST", { carId: r.id, direction: "down" })}
                          className="btn btn-secondary btn-sm disabled:opacity-30"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden />
                        </button>
                        {r.byAdmin ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => send(`rm-${r.id}`, `/api/admin/cars/${r.id}`, "POST", { action: "unfeature" })}
                            className="btn btn-secondary btn-sm"
                          >
                            {busy === `rm-${r.id}` ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : t("fcRemove")}
                          </button>
                        ) : (
                          <span className="w-[4.5rem] text-xs text-ink-soft" title={t("fcPlanNote")}>{t("fcFromPlan")}</span>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.some((r) => !r.byAdmin) && <p className="mt-3 text-xs text-ink-soft">{t("fcPlanNote")}</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
          <h2 className="mb-4 text-base font-bold text-ink">{t("fcHowTitle")}</h2>
          <div className="space-y-3">
            {([
              ["featuredInSearch", t("fcInSearch")],
              ["featuredHomeRow", t("fcHomeRow")],
              ["featuredFromPlans", t("fcFromPlans")],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between gap-4 text-sm text-ink">
                <span>{label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings[key]}
                  disabled={busy !== null}
                  onClick={() => saveSetting({ [key]: !settings[key] })}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${settings[key] ? "bg-brand" : "bg-sand-darker"}`}
                >
                  <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${settings[key] ? "translate-x-5" : "translate-x-0.5"}`} />
                </button>
              </label>
            ))}
            <div className="pt-1">
              <label htmlFor="featured-max" className="mb-1.5 block text-sm font-semibold text-ink">{t("fcMax")}</label>
              <div className="flex gap-2">
                <input
                  id="featured-max"
                  inputMode="numeric"
                  value={maxText}
                  onChange={(e) => setMaxText(e.target.value.replace(/\D/g, ""))}
                  className="input w-32"
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy !== null || Number(maxText) === settings.featuredMax}
                  onClick={() => saveSetting({ featuredMax: Number(maxText) })}
                >
                  {t("fcSave")}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-ink-soft">{t("fcMaxHint", { count: homeRowSize })}</p>
            </div>
            <p className="h-5 text-sm text-brand" aria-live="polite">
              {busy === "settings" ? t("fcSaving") : saved ? t("fcSaved") : ""}
            </p>
          </div>
        </section>

        <section className="rounded-[1.25rem] bg-sand p-5">
          <h2 className="mb-2 text-base font-bold text-ink">{t("fcAnywhereTitle")}</h2>
          <p className="text-sm text-ink-soft">{t("fcAnywhereBody")}</p>
        </section>
      </div>

      {dialog && (
        <FeatureDialog
          candidates={candidates}
          onClose={() => setDialog(false)}
          onFeature={async (carId, untilDay) => {
            const ok = await send(`feature`, `/api/admin/cars/${carId}`, "POST", {
              action: "feature",
              ...(untilDay ? { featuredUntil: endOfKigaliDay(untilDay) } : {}),
            });
            if (ok) setDialog(false);
          }}
          busy={busy === "feature"}
          error={error}
        />
      )}
    </div>
  );
}

function FeatureDialog({
  candidates,
  onClose,
  onFeature,
  busy,
  error,
}: {
  candidates: CandidateCar[];
  onClose: () => void;
  onFeature: (carId: string, untilDay: string | null) => void;
  busy: boolean;
  error: string | null;
}) {
  const t = useTranslations("admin");
  const [query, setQuery] = useState("");
  const [carId, setCarId] = useState<string | null>(null);
  const [until, setUntil] = useState("");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? candidates.filter((c) => `${c.label} ${c.owner}`.toLowerCase().includes(q)) : candidates).slice(0, 30);
  }, [query, candidates]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-labelledby="feature-title">
      <div className="w-full max-w-lg rounded-[1.25rem] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="feature-title" className="text-lg font-bold text-ink">{t("featureACar")}</h2>
          <button type="button" onClick={onClose} aria-label={t("fcCancel")} className="text-ink-soft hover:text-ink">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <label htmlFor="feature-search" className="mb-1.5 block text-sm font-semibold text-ink">{t("fcChooseCar")}</label>
        <input
          id="feature-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("fcSearchCars")}
          className="input mb-2 w-full"
          autoFocus
        />
        <ul className="mb-4 max-h-56 overflow-y-auto rounded-xl border border-sand-dark" role="listbox" aria-label={t("fcChooseCar")}>
          {matches.length === 0 && <li className="px-3 py-3 text-sm text-ink-soft">{t("fcNoCars")}</li>}
          {matches.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                role="option"
                aria-selected={carId === c.id}
                onClick={() => setCarId(c.id)}
                className={`block w-full px-3 py-2 text-left text-sm ${carId === c.id ? "bg-brand-wash font-semibold text-brand" : "text-ink hover:bg-bone"}`}
              >
                {c.label}
                <span className="block text-xs font-normal text-ink-soft">{c.owner}</span>
              </button>
            </li>
          ))}
        </ul>

        <label htmlFor="feature-until" className="mb-1.5 block text-sm font-semibold text-ink">{t("fcUntilLabel")}</label>
        <input id="feature-until" type="date" min={today} value={until} onChange={(e) => setUntil(e.target.value)} className="input w-full" />
        <p className="mt-1.5 text-xs text-ink-soft">{t("fcUntilHint")}</p>

        {error && <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t("fcCancel")}</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!carId || busy}
            onClick={() => carId && onFeature(carId, until || null)}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : t("fcConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
