"use client";

/**
 * The yellow bar shown on every page while an admin is viewing the site as
 * someone (lib/view-as.ts): whose account it is, whether changes are on, the
 * time left, and the way out. Fixed to the bottom so it never covers the
 * navigation, with a spacer so it never covers the end of a page either.
 */

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { Eye, Loader2, PencilLine, X } from "lucide-react";

export default function ViewAsBanner() {
  const { data: session, update } = useSession();
  const view = session?.viewAs;
  const t = useTranslations("viewAs");
  const locale = useLocale();
  const [now, setNow] = useState(() => Date.now());
  const [ending, setEnding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const bar = useRef<HTMLDivElement>(null);

  // Fixed panels (the owner and admin sidebars) stop above the bar.
  useEffect(() => {
    const el = bar.current;
    const root = document.documentElement;
    if (!view || !el) return;
    const set = () => root.style.setProperty("--view-as-bar", `${el.offsetHeight}px`);
    set();
    const observer = new ResizeObserver(set);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--view-as-bar");
    };
  }, [view]);

  useEffect(() => {
    if (!view) return;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [view]);

  const minutesLeft = view ? Math.max(0, Math.ceil((view.expiresAt - now) / 60_000)) : 0;

  async function end() {
    setEnding(true);
    let back = "/admin/users";
    try {
      const res = await fetch("/api/admin/view-as/end", { method: "POST" });
      back = (await res.json().catch(() => ({}))).back ?? back;
    } finally {
      await update({ viewAs: null });
      window.location.assign(`/${locale}${back}`);
    }
  }

  // Time is up: the server has already stopped treating this as a view; this
  // brings the browser back to the admin's own account.
  useEffect(() => {
    if (view && minutesLeft === 0 && !ending) void end();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, minutesLeft]);

  if (!view) return null;
  const acting = view.mode === "ACT";

  return (
    <>
      <div aria-hidden className="h-24 sm:h-16" />
      <div
        ref={bar}
        role="status"
        className="fixed inset-x-0 bottom-0 z-[70] border-t-2 border-ink/20 bg-accent text-ink shadow-[0_-4px_16px_rgba(0,0,0,0.12)]"
      >
        <div className="container flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2 text-sm">
            {acting ? <PencilLine className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
            <span>
              <strong>{t("viewingAs", { name: view.userName ?? t("thisUser") })}</strong>{" "}
              · {acting ? t("modeAct") : t("modeView")} · {t("minutesLeft", { count: minutesLeft })}
            </span>
          </p>
          <div className="flex shrink-0 gap-2">
            {!acting && (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="rounded-lg border border-ink/30 bg-white/60 px-3 py-1.5 text-sm font-semibold hover:bg-white"
              >
                {t("actButton")}
              </button>
            )}
            <button
              type="button"
              onClick={end}
              disabled={ending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-60"
            >
              {ending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {t("end")}
            </button>
          </div>
        </div>
      </div>
      {confirming && (
        <ActDialog
          name={view.userName ?? t("thisUser")}
          onClose={() => setConfirming(false)}
          onDone={async () => {
            await update({ viewAs: view.sessionId });
            setConfirming(false);
            window.location.reload();
          }}
        />
      )}
    </>
  );
}

function ActDialog({ name, onClose, onDone }: { name: string; onClose: () => void; onDone: () => Promise<void> }) {
  const t = useTranslations("viewAs");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/view-as/act", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("failed"));
        return;
      }
      await onDone();
    } catch {
      setError(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-labelledby="va-act-title">
      <div className="w-full max-w-md rounded-[1.25rem] bg-white p-5 shadow-xl">
        <div className="mb-2 flex items-start justify-between gap-3">
          <h2 id="va-act-title" className="text-base font-bold text-ink">{t("actTitle", { name })}</h2>
          <button type="button" onClick={onClose} aria-label={t("cancel")} className="text-ink-soft hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-2 text-sm text-ink-soft">{t("actBody")}</p>
        <ul className="mb-4 list-disc space-y-0.5 pl-5 text-sm text-ink-soft">
          <li>{t("never1")}</li>
          <li>{t("never2")}</li>
          <li>{t("never3")}</li>
        </ul>
        <label htmlFor="va-act-reason" className="mb-1.5 block text-sm font-semibold text-ink">{t("actReason")}</label>
        <textarea
          id="va-act-reason"
          className="input min-h-[80px] w-full"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
        />
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t("cancel")}</button>
          <button type="button" className="btn btn-primary" disabled={busy || reason.trim().length < 10} onClick={confirm}>
            {t("actConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
