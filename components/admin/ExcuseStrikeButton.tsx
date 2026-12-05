"use client";

/**
 * Excuses an owner strike when the cancellation had a valid reason (an
 * accident, a breakdown, a documented emergency). An excused strike no longer
 * counts toward suspension. The note is required and kept on the record.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Loader2 } from "lucide-react";

export default function ExcuseStrikeButton({ strikeId }: { strikeId: string }) {
  const t = useTranslations("adminActions");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/strikes/${strikeId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: note.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("actionFailed"));
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError(tc("networkRetry"));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 rounded-lg border border-sand-dark px-2 py-1 text-[11px] font-semibold text-ink-muted hover:border-brand hover:text-brand"
      >
        {t("excuseStrike")}
      </button>
    );
  }

  return (
    <div className="mt-1 w-56 space-y-1.5 text-left">
      <label className="block text-[11px] text-ink-muted">
        {t("excuseWhy")}
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          autoFocus
          className="mt-1 w-full rounded-lg border border-sand-dark px-2 py-1 text-xs"
        />
      </label>
      {error && <p className="text-[11px] text-danger">{error}</p>}
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={submit}
          disabled={busy || note.trim().length < 5}
          className="flex items-center gap-1 rounded-lg bg-brand px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
          {t("excuseStrike")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={busy}
          className="rounded-lg px-2 py-1 text-[11px] font-semibold text-ink-soft"
        >
          {t("back")}
        </button>
      </div>
    </div>
  );
}
