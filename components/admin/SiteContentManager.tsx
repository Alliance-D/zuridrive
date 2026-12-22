"use client";

/**
 * Admin → Site content: the home page's sections, in order, each with its
 * text in English and Kinyarwanda, and the questions it shows. One save
 * sends everything that changed. See lib/site-content.ts.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, Eye, EyeOff, Pencil, RotateCcw, X } from "lucide-react";
import { Badge } from "@/components/admin/ui";
import {
  HOME_FIELDS,
  MAX_FAQ,
  SITE_LOCALES,
  maxLengthFor,
  type HomeField,
  type HomeSection,
  type SiteLocale,
} from "@/lib/site-content-fields";

type Values = Record<string, string>; // "heroTitle:en" → text

export interface SiteContentProps {
  /** What each field shows now: the saved text, else the built-in one. */
  values: Values;
  /** The built-in translation of each field. */
  builtIn: Values;
  order: HomeSection[];
  hidden: HomeSection[];
  /** The questions shown now, in order. */
  faq: string[];
  questions: { key: string; text: string }[];
}

const id = (key: string, locale: SiteLocale) => `${key}:${locale}`;

export default function SiteContentManager(props: SiteContentProps) {
  const t = useTranslations("siteContent");
  const router = useRouter();

  // What was last saved, to tell what has changed since.
  const [base, setBase] = useState(() => ({ values: props.values, order: props.order, hidden: props.hidden, faq: props.faq }));
  const [values, setValues] = useState(props.values);
  const [order, setOrder] = useState(props.order);
  const [hidden, setHidden] = useState(props.hidden);
  const [faq, setFaq] = useState(props.faq);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const changedTexts = Object.keys(values).filter((k) => values[k] !== base.values[k]);
  const dirty =
    changedTexts.length > 0 ||
    order.join() !== base.order.join() ||
    [...hidden].sort().join() !== [...base.hidden].sort().join() ||
    faq.join() !== base.faq.join();
  const tooLong = Object.keys(values).some((k) => values[k].trim().length > maxLengthFor(k.split(":")[0]));

  function kindLabel(f: HomeField) {
    if (f.kind === "button" && f.n) return t("kind_buttonN", { n: f.n });
    return t(`kind_${f.kind}`, { n: f.n ?? 0 });
  }

  function move(s: HomeSection, by: -1 | 1) {
    setOrder((o) => {
      const i = o.indexOf(s);
      const j = i + by;
      if (j < 0 || j >= o.length) return o;
      const next = [...o];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setNotice(null);
  }

  function toggleHidden(s: HomeSection) {
    setHidden((h) => (h.includes(s) ? h.filter((x) => x !== s) : [...h, s]));
    setNotice(null);
  }

  function setValue(key: string, locale: SiteLocale, v: string) {
    setValues((vs) => ({ ...vs, [id(key, locale)]: v }));
    setNotice(null);
  }

  function toggleFaq(q: string) {
    setFaq((f) => (f.includes(q) ? f.filter((x) => x !== q) : f.length >= MAX_FAQ ? f : [...f, q]));
    setNotice(null);
  }

  function discard() {
    setValues(base.values);
    setOrder(base.order);
    setHidden(base.hidden);
    setFaq(base.faq);
    setNotice(null);
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/site-content", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texts: changedTexts.map((k) => {
            const [key, locale] = k.split(":");
            return { key, locale, value: values[k] };
          }),
          order,
          hidden,
          faq,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data.error ?? t("saveFailed") });
        return;
      }
      // An emptied field now shows the built-in text again.
      const shown = { ...values };
      for (const k of Object.keys(shown)) if (!shown[k].trim()) shown[k] = props.builtIn[k];
      setValues(shown);
      setBase({ values: shown, order, hidden, faq });
      setNotice({ ok: true, text: t("saved") });
      router.refresh();
    } catch {
      setNotice({ ok: false, text: t("saveFailed") });
    } finally {
      setBusy(false);
    }
  }

  const sections: ("hero" | HomeSection)[] = ["hero", ...order];

  return (
    <div className="flex flex-col gap-3 pb-24">
      {sections.map((s) => {
        const def = HOME_FIELDS.find((h) => h.section === s)!;
        const isHidden = s !== "hero" && hidden.includes(s);
        const edits = def.fields.reduce(
          (n, f) => n + SITE_LOCALES.filter((l) => values[id(f.key, l)].trim() !== props.builtIn[id(f.key, l)]).length,
          0,
        );
        const pos = s === "hero" ? -1 : order.indexOf(s);
        let lastGroup: string | undefined;

        return (
          <section key={s} className={`rounded-[1.25rem] border border-sand-dark bg-white ${isHidden ? "opacity-70" : ""}`}>
            <div className="flex flex-wrap items-center gap-3 p-4">
              {/* min-w keeps the name readable: on a phone the buttons wrap below it. */}
              <div className="flex min-w-[10rem] flex-1 flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-ink">{t(`section_${s}`)}</h2>
                {s === "hero" && <Badge>{t("alwaysFirst")}</Badge>}
                {isHidden && <Badge tone="warn">{t("hiddenBadge")}</Badge>}
                {edits > 0 && <Badge tone="info">{t("changedBadge", { count: edits })}</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {s !== "hero" && (
                  <>
                    <IconButton label={t("moveUp")} disabled={pos === 0} onClick={() => move(s, -1)}>
                      <ChevronUp size={16} aria-hidden />
                    </IconButton>
                    <IconButton label={t("moveDown")} disabled={pos === order.length - 1} onClick={() => move(s, 1)}>
                      <ChevronDown size={16} aria-hidden />
                    </IconButton>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleHidden(s)}>
                      {isHidden ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}
                      {isHidden ? t("show") : t("hide")}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-expanded={open === s}
                  onClick={() => setOpen(open === s ? null : s)}
                >
                  {open === s ? <X size={15} aria-hidden /> : <Pencil size={15} aria-hidden />}
                  {open === s ? t("closeText") : t("editText")}
                </button>
              </div>
            </div>

            {open === s && (
              <div className="border-t border-sand-dark p-4">
                <div className="mb-2 hidden grid-cols-[180px_1fr_1fr] gap-3 text-xs font-bold uppercase tracking-[0.06em] text-ink-soft md:grid">
                  <span />
                  <span>{t("english")}</span>
                  <span>{t("kinyarwanda")}</span>
                </div>
                <div className="flex flex-col gap-4">
                  {def.fields.map((f) => {
                    const groupHeading = f.group && f.group !== lastGroup ? f.group : null;
                    lastGroup = f.group;
                    const changed = SITE_LOCALES.map((l) => values[id(f.key, l)].trim() !== props.builtIn[id(f.key, l)]);
                    const long = maxLengthFor(f.key) > 120;
                    return (
                      <div key={f.key}>
                        {groupHeading && (
                          <h3 className="mb-3 mt-2 text-sm font-bold text-brand">{t(`group_${groupHeading}`)}</h3>
                        )}
                        <div className="grid gap-2 md:grid-cols-[180px_1fr_1fr] md:gap-3">
                          <div className="pt-2">
                            <p className="text-sm font-semibold text-ink">{kindLabel(f)}</p>
                            {(changed[0] || changed[1]) && (
                              <button
                                type="button"
                                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                                onClick={() => SITE_LOCALES.forEach((l) => setValue(f.key, l, props.builtIn[id(f.key, l)]))}
                              >
                                <RotateCcw size={12} aria-hidden /> {t("useBuiltIn")}
                              </button>
                            )}
                          </div>
                          {SITE_LOCALES.map((l, i) => {
                            const v = values[id(f.key, l)];
                            const max = maxLengthFor(f.key);
                            const over = v.trim().length > max;
                            const common = {
                              value: v,
                              "aria-label": `${kindLabel(f)} (${l === "en" ? t("english") : t("kinyarwanda")})`,
                              lang: l,
                              placeholder: props.builtIn[id(f.key, l)],
                              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                                setValue(f.key, l, e.target.value),
                              className: `input ${over ? "input-error" : changed[i] ? "!border-brand" : ""}`,
                            };
                            return (
                              <div key={l}>
                                <span className="mb-1 block text-xs font-semibold text-ink-soft md:hidden">
                                  {l === "en" ? t("english") : t("kinyarwanda")}
                                </span>
                                {long ? <textarea rows={3} {...common} /> : <input type="text" {...common} />}
                                {over && <p className="mt-1 text-xs text-danger">{t("tooLong", { max })}</p>}
                                {!over && !v.trim() && <p className="mt-1 text-xs text-ink-soft">{t("emptyMeansBuiltIn")}</p>}
                                {!over && v.trim() && changed[i] && !changed[1 - i] && (
                                  <p className="mt-1 text-xs text-warning-dark">
                                    {i === 0 ? t("onlyEnChanged") : t("onlyRwChanged")}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {s === "faq" && (
                    <div className="mt-2 border-t border-sand-dark pt-4">
                      <h3 className="text-sm font-bold text-ink">{t("faqPick")}</h3>
                      <p className="mb-3 text-sm text-ink-soft">{t("faqPickSub", { max: MAX_FAQ })}</p>
                      <ul className="grid gap-2 md:grid-cols-2">
                        {props.questions.map((q) => {
                          const at = faq.indexOf(q.key);
                          const full = at < 0 && faq.length >= MAX_FAQ;
                          return (
                            <li key={q.key}>
                              <label
                                className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${
                                  at >= 0 ? "border-brand bg-brand-wash" : "border-sand-dark"
                                } ${full ? "opacity-50" : "cursor-pointer"}`}
                              >
                                <input
                                  type="checkbox"
                                  className="mt-0.5"
                                  checked={at >= 0}
                                  disabled={full}
                                  onChange={() => toggleFaq(q.key)}
                                />
                                <span className="flex-1 text-ink">{q.text}</span>
                                {at >= 0 && <span className="text-xs font-bold text-brand">{at + 1}</span>}
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                      {faq.length >= MAX_FAQ && <p className="mt-2 text-xs text-ink-soft">{t("faqLimit", { max: MAX_FAQ })}</p>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })}

      {(dirty || notice) && (
        <div className="sticky bottom-[calc(var(--view-as-bar,0px)+1rem)] z-10 mt-2 flex flex-wrap items-center justify-between gap-3 rounded-[1.25rem] border border-sand-dark bg-white p-4 shadow-[var(--shadow-lg)]">
          <p role="status" className={`text-sm ${notice ? (notice.ok ? "text-success" : "text-danger") : "text-ink-soft"}`}>
            {notice ? notice.text : t("unsaved")}
          </p>
          {dirty && (
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={discard} disabled={busy}>
                {t("discard")}
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={busy || tooLong}>
                {busy ? t("saving") : t("save")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-full border border-sand-dark text-ink hover:bg-bone disabled:opacity-40"
    >
      {children}
    </button>
  );
}
