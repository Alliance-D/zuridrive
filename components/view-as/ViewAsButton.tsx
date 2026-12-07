"use client";

/**
 * "View as this user" on an admin's user page. Asks for the reason, starts
 * the view (view only, 30 minutes) and opens the site as that person sees it.
 */

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { Eye, X } from "lucide-react";

export default function ViewAsButton({ userId, name }: { userId: string; name: string }) {
  const t = useTranslations("viewAs");
  const locale = useLocale();
  const { update } = useSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/view-as", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("failed"));
        return;
      }
      await update({ viewAs: data.sessionId });
      window.location.assign(`/${locale}${data.home}`);
    } catch {
      setError(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-secondary inline-flex items-center gap-1.5" onClick={() => setOpen(true)}>
        <Eye className="h-4 w-4" aria-hidden />
        {t("start")}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-labelledby="va-title">
          <div className="w-full max-w-md rounded-[1.25rem] bg-white p-5 shadow-xl">
            <div className="mb-2 flex items-start justify-between gap-3">
              <h2 id="va-title" className="text-base font-bold text-ink">{t("startTitle", { name })}</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("cancel")} className="text-ink-soft hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-sm text-ink-soft">{t("startBody")}</p>
            <label htmlFor="va-reason" className="mb-1.5 block text-sm font-semibold text-ink">{t("reason")}</label>
            <textarea
              id="va-reason"
              className="input min-h-[80px] w-full"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("reasonPlaceholder")}
              maxLength={500}
            />
            <p className="mt-1 text-xs text-ink-soft">{t("reasonHint")}</p>
            {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>{t("cancel")}</button>
              <button type="button" className="btn btn-primary" disabled={busy || reason.trim().length < 10} onClick={start}>
                {t("startConfirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
