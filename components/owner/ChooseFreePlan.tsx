"use client";

/** The Free plan card's button (app/api/owner/subscription/free). */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Loader2 } from "lucide-react";

export default function ChooseFreePlan({ isCurrent }: { isCurrent: boolean }) {
  const t = useTranslations("owner");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isCurrent) {
    return (
      <p className="mt-4 rounded-lg bg-brand-wash px-3 py-2 text-center text-xs font-semibold text-brand">
        {t("freePlanCurrent")}
      </p>
    );
  }

  async function choose() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/owner/subscription/free", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.code === "PAID_PLAN_ACTIVE" ? t("freePlanPaidActive") : t("freePlanFailed"));
        return;
      }
      router.refresh();
    } catch {
      setError(t("freePlanFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <button type="button" onClick={choose} disabled={busy} className="btn btn-secondary btn-sm w-full">
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {t("freePlanChoose")}
      </button>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
