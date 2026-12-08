"use client";

/**
 * Admin: promo codes, the editor for one code, and the monthly limit on what
 * codes may take off booking fees. Super Admin only. See lib/promo.ts.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { Badge, EmptyRow, TableWrap, Th } from "@/components/admin/ui";
import { TIME_ZONE } from "@/lib/booking/weekdays";
import type { PromotionStatus } from "./PromotionsManager";

export interface PromoCodeRow {
  id: string;
  code: string;
  description: string | null;
  discountType: "PERCENT" | "FIXED";
  discountValue: number;
  maxDiscount: number | null;
  currency: string;
  maxUses: number | null;
  usedCount: number;
  perUserLimit: number;
  firstBookingOnly: boolean;
  startDay: string;
  endDay: string | null;
  isActive: boolean;
  status: PromotionStatus;
  /** Taken off fees so far, uses that were reversed left out. */
  given: string;
  discountLabel: string;
  datesLabel: string;
  /** Used at least once: the code and discount can no longer change. */
  locked: boolean;
}

const STATUS_TONE: Record<PromotionStatus, "success" | "info" | "neutral" | "warn"> = {
  live: "success",
  scheduled: "info",
  ended: "neutral",
  off: "warn",
};

export default function PromoCodesManager({
  rows,
  currencies,
  cap,
  spentLabel,
  capLabel,
}: {
  rows: PromoCodeRow[];
  currencies: string[];
  cap: number | null;
  spentLabel: string;
  capLabel: string | null;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [editing, setEditing] = useState<PromoCodeRow | "new" | null>(null);
  const [capText, setCapText] = useState(cap == null ? "" : String(cap));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusLabel: Record<PromotionStatus, string> = {
    live: t("prStatusLive"),
    scheduled: t("prStatusScheduled"),
    ended: t("prStatusEnded"),
    off: t("prStatusOff"),
  };

  async function saveCap() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/admin/promo-codes/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ promoMonthlyCap: capText.trim() === "" ? null : Number(capText) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? t("prFailed"));
      else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setError(t("prFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex justify-end">
        <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" aria-hidden /> {t("pcNew")}
        </button>
      </div>

      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        {rows.length === 0 ? (
          <EmptyRow>{t("pcEmpty")}</EmptyRow>
        ) : (
          <TableWrap>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>{t("pcColCode")}</Th>
                  <Th>{t("pcColDiscount")}</Th>
                  <Th>{t("pcColUsed")}</Th>
                  <Th>{t("pcColGiven")}</Th>
                  <Th>{t("prColDates")}</Th>
                  <Th>{t("prColStatus")}</Th>
                  <Th>{""}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="border-b border-sand-dark py-3 pr-4 text-sm">
                      <span className="block font-mono font-bold text-ink">{r.code}</span>
                      {r.description && <span className="block max-w-[22rem] text-ink-soft">{r.description}</span>}
                    </td>
                    <td className="border-b border-sand-dark py-3 pr-4 text-sm text-ink">
                      {r.discountLabel}
                      <span className="block text-xs text-ink-soft">
                        {[
                          r.perUserLimit === 1 ? t("pcOncePerPerson") : t("pcTimesPerPerson", { count: r.perUserLimit }),
                          r.firstBookingOnly ? t("pcFirstOnly") : null,
                        ].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">
                      {r.maxUses != null ? t("pcUsedOf", { used: r.usedCount, max: r.maxUses }) : r.usedCount}
                    </td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">{r.given}</td>
                    <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">{r.datesLabel}</td>
                    <td className="border-b border-sand-dark py-3 pr-4">
                      <Badge tone={STATUS_TONE[r.status]}>{statusLabel[r.status]}</Badge>
                    </td>
                    <td className="border-b border-sand-dark py-3 text-right">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(r)}>
                        {t("prEdit")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
          <h2 className="mb-1 text-base font-bold text-ink">{t("pcCapTitle")}</h2>
          <p className="mb-4 text-sm text-ink-soft">{t("pcCapBody")}</p>
          <p className="mb-4 text-sm text-ink">
            {capLabel ? t("pcCapSpent", { spent: spentLabel, cap: capLabel }) : t("pcCapSpentNoLimit", { spent: spentLabel })}
          </p>
          <label htmlFor="pc-cap" className="mb-1.5 block text-sm font-semibold text-ink">{t("pcCapLabel")}</label>
          <div className="flex gap-2">
            <input
              id="pc-cap"
              inputMode="numeric"
              value={capText}
              onChange={(e) => { setCapText(e.target.value.replace(/\D/g, "")); setSaved(false); }}
              className="input w-44"
              placeholder={t("pcCapNone")}
            />
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={saveCap}>
              {busy ? t("fcSaving") : saved ? t("fcSaved") : t("fcSave")}
            </button>
          </div>
          <p className="mt-1 text-xs text-ink-soft">{t("pcCapHint")}</p>
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
        </section>
        <section className="rounded-[1.25rem] bg-sand p-5 text-sm text-ink-soft">
          <h2 className="mb-2 text-base font-bold text-ink">{t("pcHowTitle")}</h2>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>{t("pcHow1")}</li>
            <li>{t("pcHow2")}</li>
            <li>{t("pcHow3")}</li>
            <li>{t("pcHow4")}</li>
          </ul>
        </section>
      </div>

      {editing && (
        <CodeEditor initial={editing === "new" ? null : editing} currencies={currencies} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function CodeEditor({
  initial,
  currencies,
  onClose,
}: {
  initial: PromoCodeRow | null;
  currencies: string[];
  onClose: () => void;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const locked = initial?.locked ?? false;
  const [f, setF] = useState({
    code: initial?.code ?? "",
    description: initial?.description ?? "",
    discountType: initial?.discountType ?? ("PERCENT" as "PERCENT" | "FIXED"),
    discountValue: initial ? String(initial.discountValue) : "",
    maxDiscount: initial?.maxDiscount != null ? String(initial.maxDiscount) : "",
    currency: initial?.currency ?? currencies[0] ?? "RWF",
    maxUses: initial?.maxUses != null ? String(initial.maxUses) : "",
    perUserLimit: initial ? String(initial.perUserLimit) : "1",
    firstBookingOnly: initial?.firstBookingOnly ?? false,
    startDay: initial?.startDay ?? new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date()),
    endDay: initial?.endDay ?? "",
    isActive: initial?.isActive ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const digits = (v: string) => v.replace(/\D/g, "");

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(initial ? `/api/admin/promo-codes/${initial.id}` : "/api/admin/promo-codes", {
        method: initial ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: f.code,
          description: f.description,
          discountType: f.discountType,
          discountValue: num(f.discountValue) ?? 0,
          maxDiscount: f.discountType === "PERCENT" ? num(f.maxDiscount) : null,
          currency: f.currency,
          maxUses: num(f.maxUses),
          perUserLimit: num(f.perUserLimit) ?? 1,
          firstBookingOnly: f.firstBookingOnly,
          startsAt: `${f.startDay}T00:00:00+02:00`,
          endsAt: f.endDay ? `${f.endDay}T23:59:59+02:00` : null,
          isActive: f.isActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("prFailed"));
        return;
      }
      router.refresh();
      onClose();
    } catch {
      setError(t("prFailed"));
    } finally {
      setBusy(false);
    }
  }

  const field = "input w-full";
  const label = "mb-1.5 block text-sm font-semibold text-ink";

  return (
    // Fits the screen: header and buttons stay put, only the form scrolls.
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-labelledby="code-editor-title">
      <div className="flex max-h-full w-full max-w-xl flex-col rounded-[1.25rem] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-sand-dark px-6 py-4">
          <h2 id="code-editor-title" className="text-lg font-bold text-ink">{initial ? t("pcEditTitle") : t("pcNew")}</h2>
          <button type="button" onClick={onClose} aria-label={t("fcCancel")} className="text-ink-soft hover:text-ink">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {locked && <p className="rounded-xl bg-sand px-3 py-2.5 text-sm text-ink-soft">{t("pcLocked")}</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pc-code" className={label}>{t("pcCode")}</label>
              <input
                id="pc-code"
                className={`${field} font-mono uppercase`}
                value={f.code}
                disabled={locked}
                maxLength={20}
                onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              />
              <p className="mt-1 text-xs text-ink-soft">{t("pcCodeHint")}</p>
            </div>
            <div>
              <label htmlFor="pc-desc" className={label}>{t("pcDescription")}</label>
              <input id="pc-desc" className={field} maxLength={120} value={f.description} onChange={(e) => set("description", e.target.value)} />
            </div>
          </div>

          <fieldset disabled={locked} className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="pc-type" className={label}>{t("pcType")}</label>
              <select id="pc-type" className={field} value={f.discountType} onChange={(e) => set("discountType", e.target.value as "PERCENT" | "FIXED")}>
                <option value="PERCENT">{t("pcTypePercent")}</option>
                <option value="FIXED">{t("pcTypeFixed")}</option>
              </select>
            </div>
            <div>
              <label htmlFor="pc-value" className={label}>{f.discountType === "PERCENT" ? t("pcValuePercent") : t("pcValueAmount")}</label>
              <input id="pc-value" inputMode="numeric" className={field} value={f.discountValue} onChange={(e) => set("discountValue", digits(e.target.value))} />
            </div>
            {f.discountType === "PERCENT" ? (
              <div>
                <label htmlFor="pc-max" className={label}>{t("pcMaxDiscount")}</label>
                <input id="pc-max" inputMode="numeric" className={field} placeholder={t("pcNoLimit")} value={f.maxDiscount} onChange={(e) => set("maxDiscount", digits(e.target.value))} />
              </div>
            ) : (
              <div>
                <label htmlFor="pc-currency" className={label}>{t("pcCurrency")}</label>
                <select id="pc-currency" className={field} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
                  {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            )}
          </fieldset>
          <p className="-mt-2 text-xs text-ink-soft">{t("pcFeeOnly")}</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pc-uses" className={label}>{t("pcMaxUses")}</label>
              <input id="pc-uses" inputMode="numeric" className={field} placeholder={t("pcNoLimit")} value={f.maxUses} onChange={(e) => set("maxUses", digits(e.target.value))} />
            </div>
            <div>
              <label htmlFor="pc-per" className={label}>{t("pcPerPerson")}</label>
              <input id="pc-per" inputMode="numeric" className={field} value={f.perUserLimit} onChange={(e) => set("perUserLimit", digits(e.target.value))} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={f.firstBookingOnly} onChange={(e) => set("firstBookingOnly", e.target.checked)} />
            {t("pcFirstOnlyLabel")}
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pc-start" className={label}>{t("prStarts")}</label>
              <input id="pc-start" type="date" className={field} value={f.startDay} onChange={(e) => set("startDay", e.target.value)} />
            </div>
            <div>
              <label htmlFor="pc-end" className={label}>{t("prEnds")}</label>
              <input id="pc-end" type="date" className={field} min={f.startDay} value={f.endDay} onChange={(e) => set("endDay", e.target.value)} />
              <p className="mt-1 text-xs text-ink-soft">{t("prEndsHint")}</p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <input type="checkbox" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} />
            {t("pcActive")}
          </label>
        </div>

        <div className="border-t border-sand-dark px-6 py-4">
          {error && <p role="alert" className="mb-3 text-sm font-semibold text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t("fcCancel")}</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
              {busy ? t("fcSaving") : t("fcSave")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
