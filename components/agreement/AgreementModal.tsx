"use client";

/** The rental agreement, filled in with the trip so far, over the booking wizard. */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import type { AgreementFacts, OwnerTerms } from "@/lib/agreement-template";
import { AgreementPreview } from "@/components/agreement/AgreementDocument";

export default function AgreementModal({
  facts,
  terms,
  onClose,
}: {
  facts: AgreementFacts;
  terms: OwnerTerms;
  onClose: () => void;
}) {
  const t = useTranslations("agreement.ui");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/50 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="agreement-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[1.5rem] bg-white sm:rounded-[1.5rem]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-sand-dark px-5 py-4">
          <div>
            <p id="agreement-modal-title" className="text-base font-bold text-ink">{t("previewTitle")}</p>
            <p className="text-sm text-ink-soft">{t("previewNote")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sand-dark hover:bg-bone"
          >
            <X size={16} aria-hidden />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5">
          <AgreementPreview facts={facts} terms={terms} />
        </div>
        <div className="border-t border-sand-dark px-5 py-3 text-right">
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </div>
    </div>
  );
}
