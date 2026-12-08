"use client";

/** The owner's rental agreement settings, with a live preview. See lib/agreement.ts. */

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Eye, EyeOff, FileText, Upload, X } from "lucide-react";
import { MAX_OWNER_CLAUSES, type AgreementFacts } from "@/lib/agreement-template";
import { AgreementPreview } from "@/components/agreement/AgreementDocument";

interface Values {
  enabled: boolean;
  clauses: string;
  pdfUrl: string | null;
  pdfName: string | null;
}

export default function OwnerAgreementForm({ initial, sample }: { initial: Values; sample: AgreementFacts | null }) {
  const t = useTranslations("agreement.owner");
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState<"save" | "upload" | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  const tooLong = v.clauses.length > MAX_OWNER_CLAUSES;

  function set<K extends keyof Values>(k: K, value: Values[K]) {
    setV((x) => ({ ...x, [k]: value }));
    setNotice(null);
  }

  async function upload(f: File) {
    setBusy("upload");
    setNotice(null);
    try {
      const body = new FormData();
      body.append("file", f);
      body.append("folder", "agreements");
      const res = await fetch("/api/upload", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data.error ?? t("saveFailed") });
        return;
      }
      setV((x) => ({ ...x, pdfUrl: data.url, pdfName: f.name.slice(0, 120) }));
    } catch {
      setNotice({ ok: false, text: t("saveFailed") });
    } finally {
      setBusy(null);
      if (file.current) file.current.value = "";
    }
  }

  async function save() {
    setBusy("save");
    setNotice(null);
    try {
      const res = await fetch("/api/owner/agreement", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data.error ?? t("saveFailed") });
        return;
      }
      setSaved(v);
      setNotice({ ok: true, text: t("saved") });
      router.refresh();
    } catch {
      setNotice({ ok: false, text: t("saveFailed") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        <button
          type="button"
          role="switch"
          aria-checked={v.enabled}
          onClick={() => set("enabled", !v.enabled)}
          className="flex w-full items-start gap-3 rounded-xl border border-sand-dark p-3 text-left hover:border-brand"
        >
          <span className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${v.enabled ? "bg-brand" : "bg-sand-dark"}`}>
            <span className={`h-4 w-4 rounded-full bg-white transition-transform ${v.enabled ? "translate-x-4" : ""}`} />
          </span>
          <span>
            <span className="block text-sm font-semibold text-ink">{t("toggle")}</span>
            <span className="block text-sm text-ink-soft">{v.enabled ? t("on") : t("off")}</span>
          </span>
        </button>

        <label htmlFor="agreement-clauses" className="mb-1 mt-5 block text-sm font-semibold text-ink">
          {t("clausesLabel")}
        </label>
        <p className="mb-2 text-sm text-ink-soft">{t("clausesHelp", { max: MAX_OWNER_CLAUSES })}</p>
        <textarea
          id="agreement-clauses"
          rows={6}
          value={v.clauses}
          onChange={(e) => set("clauses", e.target.value)}
          className={`input ${tooLong ? "input-error" : ""}`}
        />
        <p className={`mt-1 text-right text-xs ${tooLong ? "text-danger" : "text-ink-soft"}`}>
          {v.clauses.length}/{MAX_OWNER_CLAUSES}
        </p>

        <p className="mb-1 mt-3 text-sm font-semibold text-ink">{t("pdfLabel")}</p>
        <p className="mb-2 text-sm text-ink-soft">{t("pdfHelp")}</p>
        {v.pdfUrl ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sand-dark px-3 py-2.5">
            <FileText size={18} className="text-brand" aria-hidden />
            <a href={v.pdfUrl} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-semibold text-brand hover:underline">
              {v.pdfName ?? "terms.pdf"}
            </a>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setV((x) => ({ ...x, pdfUrl: null, pdfName: null }))}>
              <X size={15} aria-hidden /> {t("remove")}
            </button>
          </div>
        ) : (
          <>
            <input
              ref={file}
              type="file"
              accept="application/pdf"
              className="sr-only"
              id="agreement-pdf"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            />
            <label htmlFor="agreement-pdf" className={`btn btn-secondary btn-sm cursor-pointer ${busy === "upload" ? "pointer-events-none opacity-60" : ""}`}>
              <Upload size={15} aria-hidden /> {busy === "upload" ? t("uploading") : t("upload")}
            </label>
          </>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-sand-dark pt-4">
          <p role="status" className={`text-sm ${notice ? (notice.ok ? "text-success" : "text-danger") : "text-ink-soft"}`}>
            {notice ? notice.text : t("keptNote")}
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={!dirty || tooLong || busy !== null}>
            {busy === "save" ? t("saving") : t("save")}
          </button>
        </div>
      </section>

      {sample && (
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
          <button type="button" className="btn btn-secondary btn-sm" aria-expanded={showPreview} onClick={() => setShowPreview((s) => !s)}>
            {showPreview ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />} {t("preview")}
          </button>
          {showPreview && (
            <div className="mt-5 border-t border-sand-dark pt-5">
              <AgreementPreview facts={sample} terms={{ clauses: v.clauses, pdfUrl: v.pdfUrl, pdfName: v.pdfName }} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
