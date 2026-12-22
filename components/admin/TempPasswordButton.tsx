"use client";

/**
 * TempPasswordButton — Super Admin only, for emergencies.
 *
 * When someone can't receive the reset code, the admin gives them a temporary
 * password by phone or in person. It is shown here once and never again; the
 * account is signed out everywhere and must choose its own password at the
 * next sign-in. Recorded in the audit log with the reason.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Loader2, AlertCircle, Copy, Check } from "lucide-react";

export default function TempPasswordButton({ userId }: { userId: string }) {
  const t = useTranslations("adminActions");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function issue() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_password", reason: reason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? `${tc("genericError")} (${res.status})`);
        return;
      }
      setPassword(data.temporaryPassword);
    } catch {
      setError(tc("networkRetry"));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setOpen(false);
    setReason("");
    setError(null);
    setPassword(null);
    setCopied(false);
    router.refresh();
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-lg border border-sand-dark px-2.5 py-1.5 text-[11px] font-semibold text-ink-muted hover:border-brand hover:text-brand"
      >
        {t("tempPassword")}
      </button>
    );
  }

  if (password) {
    return (
      <div className="w-full max-w-md space-y-2">
        <p className="text-[11px] text-ink-muted">{t("tempPasswordShownOnce")}</p>
        <div className="flex items-center gap-2">
          <code className="rounded-lg bg-bone px-2.5 py-1.5 font-mono text-sm tracking-wider text-ink">
            {password}
          </code>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(password);
                setCopied(true);
              } catch {
                // Clipboard blocked: it can still be read off the screen.
              }
            }}
            className="flex items-center gap-1 rounded-lg border border-sand-dark px-2 py-1.5 text-[11px] font-semibold text-ink-muted"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? t("tempPasswordCopied") : t("tempPasswordCopy")}
          </button>
        </div>
        <button
          onClick={close}
          className="rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-semibold text-white"
        >
          {t("tempPasswordDone")}
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md space-y-2">
      <p className="rounded-lg bg-warning-tint px-2.5 py-1.5 text-[11px] text-warning-dark">
        {t("tempPasswordWarning")}
      </p>
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t("tempPasswordReason")}
        autoFocus
        className="w-full rounded-lg border border-sand-dark px-2.5 py-1.5 text-xs"
      />
      {error && (
        <div className="flex items-start gap-1.5 rounded-lg bg-danger-bg p-2">
          <AlertCircle className="mt-px h-3 w-3 shrink-0 text-danger" />
          <p className="text-[11px] text-danger">{error}</p>
        </div>
      )}
      <div className="flex gap-1.5">
        <button
          onClick={issue}
          disabled={busy || reason.trim().length < 10}
          className="flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
          {t("tempPasswordConfirm")}
        </button>
        <button
          onClick={close}
          disabled={busy}
          className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-ink-soft"
        >
          {tc("cancel")}
        </button>
      </div>
      <p className="text-[10px] text-ink-faint">
        {reason.trim().length < 10
          ? t("tempPasswordReasonCount", { count: reason.trim().length })
          : t("tempPasswordLogged")}
      </p>
    </div>
  );
}
