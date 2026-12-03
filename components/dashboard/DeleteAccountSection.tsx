"use client";

/**
 * Close the account — see app/api/me/route.ts.
 *
 * Two steps on purpose: the first click only explains what happens, so nobody
 * loses an account to a stray tap. The password is asked for in the same
 * cases the password form asks for the current one.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { signOut } from "next-auth/react";
import { Trash2, Loader2, AlertCircle } from "lucide-react";

export default function DeleteAccountSection({
  needsPassword,
}: {
  needsPassword: boolean;
}) {
  const t = useTranslations("dashboard");
  const ta = useTranslations("auth");

  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function closeAccount() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(needsPassword ? { password } : {}),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? t("couldntSave"));
        return;
      }
      await signOut({ callbackUrl: "/" });
    } catch {
      setError(t("couldntSave"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-sand-dark">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink">
        <Trash2 className="h-4 w-4 text-ink-faint" />
        {t("closeAccount")}
      </h3>
      <p className="mb-4 text-xs text-ink-soft">{t("closeAccountHint")}</p>

      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="rounded-full border border-danger-soft px-4 py-2 text-sm font-semibold text-danger-strong hover:bg-danger-tint"
        >
          {t("closeAccount")}
        </button>
      ) : (
        <div className="grid gap-3 sm:max-w-sm">
          {needsPassword && (
            <div>
              <label
                htmlFor="close-account-password"
                className="mb-1 block text-xs font-semibold text-ink-soft"
              >
                {ta("password")}
              </label>
              <input
                id="close-account-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-lg border border-sand-dark bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand"
              />
            </div>
          )}

          {error && (
            <p className="flex items-center gap-1.5 text-xs text-danger-error">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={closeAccount}
              disabled={busy || (needsPassword && !password)}
              className="flex items-center gap-2 rounded-full bg-danger-strong px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t("closeAccountConfirm")}
            </button>
            <button
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
              className="text-sm text-ink-soft underline"
            >
              {t("keepAccount")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
