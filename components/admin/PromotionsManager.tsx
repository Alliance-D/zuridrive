"use client";

/**
 * Admin: the promotions list and the editor for one promotion. See
 * lib/promotions.ts for how they show on the site.
 */

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ImagePlus, Plus, X } from "lucide-react";
import { completeLink } from "@/lib/promotion-link";
import { Badge, EmptyRow, TableWrap, Th } from "@/components/admin/ui";
import { TIME_ZONE } from "@/lib/booking/weekdays";

export type PromotionStatus = "live" | "scheduled" | "ended" | "off";
type Placement = "BANNER" | "HOME_CARD" | "POPUP";
type Audience = "EVERYONE" | "SIGNED_OUT" | "RENTERS" | "OWNERS";
const PAGES = ["home", "cars", "car", "owners"] as const;
type Page = (typeof PAGES)[number];

export interface PromotionRow {
  id: string;
  name: string;
  placement: Placement;
  audience: Audience;
  /** Owner promotions: days Top Owners see it before other owners. */
  topOwnersFirstDays: number;
  pages: Page[];
  titleEn: string;
  titleRw: string;
  bodyEn: string | null;
  bodyRw: string | null;
  ctaEn: string | null;
  ctaRw: string | null;
  linkUrl: string | null;
  imageUrl: string | null;
  promoCode: string | null;
  /** Kigali calendar days, "2026-12-07". */
  startDay: string;
  endDay: string | null;
  isActive: boolean;
  status: PromotionStatus;
  /** Signed-in people who have been shown the popup. */
  seen: number;
  datesLabel: string;
}

const STATUS_TONE: Record<PromotionStatus, "success" | "info" | "neutral" | "warn"> = {
  live: "success",
  scheduled: "info",
  ended: "neutral",
  off: "warn",
};

export default function PromotionsManager({ rows }: { rows: PromotionRow[] }) {
  const t = useTranslations("admin");
  const [editing, setEditing] = useState<PromotionRow | "new" | null>(null);

  const placementLabel: Record<Placement, string> = {
    BANNER: t("prPlaceBanner"),
    HOME_CARD: t("prPlaceCard"),
    POPUP: t("prPlacePopup"),
  };
  const audienceLabel: Record<Audience, string> = {
    EVERYONE: t("prAudEveryone"),
    SIGNED_OUT: t("prAudSignedOut"),
    RENTERS: t("prAudRenters"),
    OWNERS: t("prAudOwners"),
  };
  const pageLabel: Record<Page, string> = {
    home: t("prPageHome"),
    cars: t("prPageCars"),
    car: t("prPageCar"),
    owners: t("prPageOwners"),
  };
  const statusLabel: Record<PromotionStatus, string> = {
    live: t("prStatusLive"),
    scheduled: t("prStatusScheduled"),
    ended: t("prStatusEnded"),
    off: t("prStatusOff"),
  };

  return (
    <>
      <div className="flex justify-end">
        <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" aria-hidden /> {t("prNew")}
        </button>
      </div>

      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        {rows.length === 0 ? (
          <EmptyRow>{t("prEmpty")}</EmptyRow>
        ) : (
          <TableWrap>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>{t("prColPromotion")}</Th>
                  <Th>{t("prColWhere")}</Th>
                  <Th>{t("prColWho")}</Th>
                  <Th>{t("prColDates")}</Th>
                  <Th>{t("prColStatus")}</Th>
                  <Th>{""}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="border-b border-sand-dark py-3 pr-4 text-sm">
                      <span className="block font-semibold text-ink">{r.name}</span>
                      <span className="block max-w-[28rem] text-ink-soft">{r.titleEn}</span>
                      {r.promoCode && <span className="mt-1 inline-block font-mono text-xs font-bold text-brand">{r.promoCode}</span>}
                    </td>
                    <td className="border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">
                      <span className="block font-semibold text-ink">{placementLabel[r.placement]}</span>
                      {r.placement === "HOME_CARD"
                        ? pageLabel.home
                        : r.pages.length === 0
                          ? t("prPagesAll")
                          : r.pages.map((p) => pageLabel[p]).join(", ")}
                      {r.placement === "POPUP" && r.seen > 0 && (
                        <span className="block text-xs">{t("prSeenBy", { count: r.seen })}</span>
                      )}
                    </td>
                    <td className="border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">{audienceLabel[r.audience]}</td>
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

      <p className="rounded-[1.25rem] bg-sand px-5 py-4 text-sm text-ink-soft">{t("prOwnOnly")}</p>

      {editing && (
        <PromotionEditor
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          placementLabel={placementLabel}
          audienceLabel={audienceLabel}
          pageLabel={pageLabel}
        />
      )}
    </>
  );
}

function todayKigali(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
}

function PromotionEditor({
  initial,
  onClose,
  placementLabel,
  audienceLabel,
  pageLabel,
}: {
  initial: PromotionRow | null;
  onClose: () => void;
  placementLabel: Record<Placement, string>;
  audienceLabel: Record<Audience, string>;
  pageLabel: Record<Page, string>;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({
    name: initial?.name ?? "",
    placement: initial?.placement ?? ("BANNER" as Placement),
    audience: initial?.audience ?? ("EVERYONE" as Audience),
    topOwnersFirstDays: String(initial?.topOwnersFirstDays ?? 0),
    pages: initial?.pages ?? ([] as Page[]),
    titleEn: initial?.titleEn ?? "",
    titleRw: initial?.titleRw ?? "",
    bodyEn: initial?.bodyEn ?? "",
    bodyRw: initial?.bodyRw ?? "",
    ctaEn: initial?.ctaEn ?? "",
    ctaRw: initial?.ctaRw ?? "",
    linkUrl: initial?.linkUrl ?? "",
    imageUrl: initial?.imageUrl ?? "",
    promoCode: initial?.promoCode ?? "",
    startDay: initial?.startDay ?? todayKigali(),
    endDay: initial?.endDay ?? "",
    isActive: initial?.isActive ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameMissing, setNameMissing] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const set =<K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("folder", "promotions");
      const res = await fetch("/api/upload", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) setError(data.error ?? t("prFailed"));
      else set("imageUrl", data.url);
    } catch {
      setError(t("prFailed"));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setError(null);
    if (!f.name.trim()) {
      setNameMissing(true);
      nameRef.current?.focus();
      nameRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(initial ? `/api/admin/promotions/${initial.id}` : "/api/admin/promotions", {
        method: initial ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...f,
          // Days are Kigali days: on from the start of the first, to the end of the last.
          startsAt: `${f.startDay}T00:00:00+02:00`,
          endsAt: f.endDay ? `${f.endDay}T23:59:59+02:00` : null,
          topOwnersFirstDays: f.audience === "OWNERS" ? Number(f.topOwnersFirstDays || 0) : 0,
          startDay: undefined,
          endDay: undefined,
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
    // The panel never grows past the screen: the header and the buttons stay
    // put and only the form between them scrolls, so no field is ever out of reach.
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-labelledby="promo-editor-title">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-[1.25rem] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-sand-dark px-6 py-4">
          <h2 id="promo-editor-title" className="text-lg font-bold text-ink">{initial ? t("prEditTitle") : t("prNew")}</h2>
          <button type="button" onClick={onClose} aria-label={t("fcCancel")} className="text-ink-soft hover:text-ink">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <label htmlFor="pr-name" className={label}>{t("prName")}</label>
            <input
              id="pr-name"
              ref={nameRef}
              className={field}
              value={f.name}
              onChange={(e) => {
                set("name", e.target.value);
                setNameMissing(false);
              }}
              maxLength={80}
              placeholder={t("prNamePlaceholder")}
              aria-invalid={nameMissing || undefined}
              aria-describedby="pr-name-note"
            />
            <p id="pr-name-note" className={`mt-1 text-xs ${nameMissing ? "font-semibold text-danger" : "text-ink-soft"}`}>
              {nameMissing ? t("prNameMissing") : t("prNameHint")}
            </p>
          </div>

          <fieldset>
            <legend className={label}>{t("prPlacement")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {(["BANNER", "HOME_CARD", "POPUP"] as const).map((p) => (
                <label
                  key={p}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm ${f.placement === p ? "border-brand bg-brand-wash font-semibold text-brand" : "border-sand-dark text-ink"}`}
                >
                  <input type="radio" name="placement" className="sr-only" checked={f.placement === p} onChange={() => set("placement", p)} />
                  {placementLabel[p]}
                  <span className="mt-0.5 block text-xs font-normal text-ink-soft">
                    {p === "BANNER" ? t("prPlaceBannerHint") : p === "HOME_CARD" ? t("prPlaceCardHint") : t("prPlacePopupHint")}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pr-audience" className={label}>{t("prAudience")}</label>
              <select id="pr-audience" className={field} value={f.audience} onChange={(e) => set("audience", e.target.value as Audience)}>
                {(["EVERYONE", "SIGNED_OUT", "RENTERS", "OWNERS"] as const).map((a) => (
                  <option key={a} value={a}>{audienceLabel[a]}</option>
                ))}
              </select>
              {f.audience === "OWNERS" && (
                <div className="mt-3">
                  <label htmlFor="pr-top-first" className={label}>{t("prTopOwnersFirst")}</label>
                  <input
                    id="pr-top-first"
                    className={field}
                    inputMode="numeric"
                    value={f.topOwnersFirstDays}
                    onChange={(e) => set("topOwnersFirstDays", e.target.value.replace(/[^\d]/g, "").slice(0, 2))}
                  />
                  <p className="mt-1 text-xs text-ink-soft">{t("prTopOwnersFirstHint")}</p>
                </div>
              )}
            </div>
            {f.placement !== "HOME_CARD" && (
              <fieldset>
                <legend className={label}>{t("prPages")}</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                  {PAGES.map((p) => (
                    <label key={p} className="flex items-center gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={f.pages.includes(p)}
                        onChange={(e) => set("pages", e.target.checked ? [...f.pages, p] : f.pages.filter((x) => x !== p))}
                      />
                      {pageLabel[p]}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-xs text-ink-soft">{t("prPagesHint")}</p>
              </fieldset>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {(["En", "Rw"] as const).map((lang) => (
              <div key={lang} className="space-y-3 rounded-xl bg-bone p-3">
                <p className="text-xs font-bold uppercase tracking-[0.06em] text-ink-soft">{lang === "En" ? "English" : "Kinyarwanda"}</p>
                <div>
                  <label htmlFor={`pr-title${lang}`} className={label}>{t("prTitle")}</label>
                  <input id={`pr-title${lang}`} className={field} maxLength={90} value={f[`title${lang}`]} onChange={(e) => set(`title${lang}`, e.target.value)} />
                </div>
                <div>
                  <label htmlFor={`pr-body${lang}`} className={label}>{t("prBody")}</label>
                  <textarea id={`pr-body${lang}`} className={`${field} min-h-[4.5rem]`} maxLength={240} value={f[`body${lang}`]} onChange={(e) => set(`body${lang}`, e.target.value)} />
                </div>
                <div>
                  <label htmlFor={`pr-cta${lang}`} className={label}>{t("prCta")}</label>
                  <input id={`pr-cta${lang}`} className={field} maxLength={30} value={f[`cta${lang}`]} onChange={(e) => set(`cta${lang}`, e.target.value)} />
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pr-link" className={label}>{t("prLink")}</label>
              <input id="pr-link" className={field} placeholder="/cars" value={f.linkUrl} onChange={(e) => set("linkUrl", e.target.value)} onBlur={() => set("linkUrl", completeLink(f.linkUrl))} />
              <p className="mt-1 text-xs text-ink-soft">{t("prLinkHint")}</p>
            </div>
            <div>
              <label htmlFor="pr-code" className={label}>{t("prCode")}</label>
              <input id="pr-code" className={`${field} uppercase`} value={f.promoCode} onChange={(e) => set("promoCode", e.target.value.toUpperCase())} maxLength={40} />
              <p className="mt-1 text-xs text-ink-soft">{t("prCodeHint")}</p>
            </div>
          </div>

          {f.placement !== "BANNER" && (
            <div>
              <span className={label}>{t("prImage")}</span>
              <div className="flex items-center gap-3">
                {f.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.imageUrl} alt="" className="h-16 w-24 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-16 w-24 items-center justify-center rounded-lg bg-sand text-ink-soft">
                    <ImagePlus className="h-5 w-5" aria-hidden />
                  </span>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); e.target.value = ""; }}
                />
                <button type="button" className="btn btn-secondary btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  {uploading ? t("prUploading") : f.imageUrl ? t("prImageChange") : t("prImageAdd")}
                </button>
                {f.imageUrl && (
                  <button type="button" className="text-sm font-semibold text-ink-soft hover:text-ink" onClick={() => set("imageUrl", "")}>
                    {t("fcRemove")}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pr-start" className={label}>{t("prStarts")}</label>
              <input id="pr-start" type="date" className={field} value={f.startDay} onChange={(e) => set("startDay", e.target.value)} />
            </div>
            <div>
              <label htmlFor="pr-end" className={label}>{t("prEnds")}</label>
              <input id="pr-end" type="date" className={field} min={f.startDay} value={f.endDay} onChange={(e) => set("endDay", e.target.value)} />
              <p className="mt-1 text-xs text-ink-soft">{t("prEndsHint")}</p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <input type="checkbox" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} />
            {t("prActive")}
          </label>
        </div>

        <div className="border-t border-sand-dark px-6 py-4">
          {error && <p role="alert" className="mb-3 text-sm font-semibold text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t("fcCancel")}</button>
            <button type="button" className="btn btn-primary" disabled={busy || uploading} onClick={save}>
              {busy ? t("fcSaving") : t("fcSave")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
