"use client";

/**
 * Accept / Decline for one booking request, small enough to sit in a list.
 * Declining asks for an optional reason first. Uses the same endpoint as the
 * banner on the booking page.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

export default function RequestActions({ bookingId }: { bookingId: string }) {
  const t = useTranslations("owner");
  const tt = useTranslations("trip");
  const tc = useTranslations("common");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function respond(action: "accept" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "accept" ? { action } : { action, rejectReason: reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("respondFailed"));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("respondFailed"));
      setBusy(false);
    }
  }

  if (declining) {
    return (
      <div className="mt-3 w-full space-y-2">
        <label htmlFor={`decline-${bookingId}`} className="block text-sm font-semibold text-ink">
          {tt("reasonForDeclining")}
        </label>
        <textarea
          id={`decline-${bookingId}`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={tt("declinePlaceholder")}
          rows={2}
          className="input w-full resize-none"
        />
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => respond("reject")} className="btn btn-sm bg-danger text-white hover:opacity-90">
            {busy ? tt("declining") : tt("confirmDecline")}
          </button>
          <button type="button" disabled={busy} onClick={() => setDeclining(false)} className="btn btn-secondary btn-sm">
            {tc("cancel")}
          </button>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => setDeclining(true)} className="btn btn-secondary btn-sm">
          {tt("decline")}
        </button>
        <button type="button" disabled={busy} onClick={() => respond("accept")} className="btn btn-primary btn-sm">
          {t("accept")}
        </button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
