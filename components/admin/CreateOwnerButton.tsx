"use client";

/**
 * CreateOwnerButton — Super Admin only (app/api/admin/users).
 *
 * Creates an owner account for someone who can't sign up alone. The temporary
 * password is shown here once, to hand over by phone or in person; the owner
 * picks their own and accepts the terms at first sign-in.
 */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { Loader2, AlertCircle, Copy, Check, UserPlus, X } from "lucide-react";

type OwnerType = "INDIVIDUAL" | "COMPANY";

export default function CreateOwnerButton() {
  const t = useTranslations("adminActions");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [ownerType, setOwnerType] = useState<OwnerType>("INDIVIDUAL");
  const [businessName, setBusinessName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingId, setExistingId] = useState<string | null>(null);
  const [created, setCreated] = useState<{ userId: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function reset() {
    setName("");
    setPhone("");
    setEmail("");
    setOwnerType("INDIVIDUAL");
    setBusinessName("");
    setError(null);
    setExistingId(null);
    setCreated(null);
    setCopied(false);
  }

  function close() {
    setOpen(false);
    if (created) router.refresh();
    reset();
  }

  async function submit() {
    setBusy(true);
    setError(null);
    setExistingId(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          ownerType,
          businessName: ownerType === "COMPANY" ? businessName.trim() : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data.code === "PHONE_TAKEN"
            ? t("createOwnerPhoneTaken")
            : data.code === "EMAIL_TAKEN"
              ? t("createOwnerEmailTaken")
              : data.code === "INVALID_PHONE"
                ? t("createOwnerInvalidPhone")
                : (data.error ?? `${tc("genericError")} (${res.status})`),
        );
        if (data.userId) setExistingId(data.userId);
        return;
      }
      setCreated({ userId: data.userId, password: data.temporaryPassword });
    } catch {
      setError(tc("networkRetry"));
    } finally {
      setBusy(false);
    }
  }

  const field =
    "w-full rounded-lg border border-sand-dark bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand";
  const label = "mb-1 block text-xs font-semibold text-ink-soft";
  const canSubmit =
    name.trim().length >= 2 && phone.trim().length >= 9 && (ownerType === "INDIVIDUAL" || businessName.trim().length >= 2);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <UserPlus className="h-4 w-4" aria-hidden />
        {t("createOwner")}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-owner-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 id="create-owner-title" className="text-base font-bold text-ink">
                {created ? t("createOwnerDoneTitle") : t("createOwner")}
              </h2>
              <button type="button" onClick={close} aria-label={tc("close")} className="text-ink-faint hover:text-ink">
                <X className="h-5 w-5" />
              </button>
            </div>

            {created ? (
              <div className="space-y-3">
                <p className="text-sm text-ink-soft">{t("createOwnerDoneBody")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded-lg bg-bone px-3 py-2 font-mono text-base tracking-wider text-ink">
                    {created.password}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(created.password);
                        setCopied(true);
                      } catch {
                        // Clipboard blocked: it can still be read off the screen.
                      }
                    }}
                    className="flex items-center gap-1 rounded-lg border border-sand-dark px-2.5 py-2 text-xs font-semibold text-ink-muted"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? t("tempPasswordCopied") : t("tempPasswordCopy")}
                  </button>
                </div>
                <p className="rounded-lg bg-warning-tint px-3 py-2 text-xs text-warning-dark">{t("tempPasswordShownOnce")}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link href={`/admin/users/${created.userId}`} onClick={close} className="btn btn-secondary btn-sm">
                    {t("createOwnerOpen")}
                  </Link>
                  <button type="button" onClick={close} className="btn btn-primary btn-sm">
                    {t("tempPasswordDone")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-ink-soft">{t("createOwnerIntro")}</p>

                <fieldset>
                  <legend className={label}>{t("createOwnerType")}</legend>
                  <div className="flex gap-2">
                    {(["INDIVIDUAL", "COMPANY"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={ownerType === v}
                        onClick={() => setOwnerType(v)}
                        className={`rounded-full border px-3 py-1.5 text-sm ${
                          ownerType === v ? "border-brand bg-brand-wash font-semibold text-brand" : "border-sand-dark text-ink"
                        }`}
                      >
                        {v === "INDIVIDUAL" ? t("createOwnerIndividual") : t("createOwnerCompany")}
                      </button>
                    ))}
                  </div>
                </fieldset>

                {ownerType === "COMPANY" && (
                  <div>
                    <label htmlFor="co-business" className={label}>{t("createOwnerBusinessName")}</label>
                    <input id="co-business" className={field} value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
                  </div>
                )}

                <div>
                  <label htmlFor="co-name" className={label}>
                    {ownerType === "COMPANY" ? t("createOwnerContactName") : t("createOwnerName")}
                  </label>
                  <input id="co-name" className={field} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
                </div>
                <div>
                  <label htmlFor="co-phone" className={label}>{t("createOwnerPhone")}</label>
                  <input
                    id="co-phone"
                    type="tel"
                    inputMode="tel"
                    className={field}
                    placeholder="078 123 4567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="co-email" className={label}>{t("createOwnerEmail")}</label>
                  <input id="co-email" type="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>

                {error && (
                  <div className="flex items-start gap-1.5 rounded-lg bg-danger-bg p-2.5">
                    <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-danger" />
                    <p className="text-xs text-danger">
                      {error}{" "}
                      {existingId && (
                        <Link href={`/admin/users/${existingId}`} onClick={close} className="font-semibold underline">
                          {t("createOwnerSeeExisting")}
                        </Link>
                      )}
                    </p>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={close} className="btn btn-secondary btn-sm">
                    {tc("cancel")}
                  </button>
                  <button type="button" onClick={submit} disabled={busy || !canSubmit} className="btn btn-primary btn-sm">
                    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    {t("createOwnerSubmit")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
