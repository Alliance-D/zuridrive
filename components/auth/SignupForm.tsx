"use client";

/**
 * SignupForm — phone-first signup for clients and owners.
 *
 * Details in, account created, signed straight in on the password they just
 * chose. When SMS is set up, a code sent to the number then confirms it is
 * theirs and has no typo, before they carry on.
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { signIn } from "next-auth/react";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { PhoneCodeStep } from "@/components/auth/PhoneCodeStep";
import { Loader2, AlertCircle, ArrowLeft, Phone, User, Mail, Building2, Lock, Eye, EyeOff, Gift } from "lucide-react";

/** A friend's invite, checked on the server from the ?ref= in the link. */
export interface SignupInvite {
  code: string;
  firstName: string;
  /** "RWF 2,000", renters only, when there is welcome credit. */
  welcome: string | null;
}

/** Kept between visits, so someone who browses before signing up keeps the invite. */
const SAVED_INVITE = "zd_ref";

export default function SignupForm({
  role,
  invite = null,
  invitesOn = false,
}: {
  role: "CLIENT" | "OWNER";
  invite?: SignupInvite | null;
  /** Referrals are switched on, so the "invite code" field is offered. */
  invitesOn?: boolean;
}) {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  // Owners only. Asked here so a company's very first listing already carries
  // the business name rather than the founder's personal name.
  const [ownerType, setOwnerType] = useState<"INDIVIDUAL" | "COMPANY">("INDIVIDUAL");
  const [businessName, setBusinessName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [inviteCode, setInviteCode] = useState(invite?.code ?? "");
  const [showInvite, setShowInvite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Signed in, and the number still to confirm with a code.
  const [confirming, setConfirming] = useState(false);

  const isOwner = role === "OWNER";

  useEffect(() => {
    try {
      if (invite) {
        localStorage.setItem(SAVED_INVITE, invite.code);
      } else if (invitesOn) {
        const saved = localStorage.getItem(SAVED_INVITE);
        if (saved) {
          setInviteCode(saved);
          setShowInvite(true);
        }
      }
    } catch {
      // Storage blocked: the code in the link still works on this visit.
    }
  }, [invite, invitesOn]);

  async function requestCode() {
    // Caught here so a mistyped confirmation does not cost an SMS to discover.
    if (password.length < 8) {
      setError(t("passwordTooShort"));
      return;
    }
    if (password !== confirm) {
      setError(t("passwordsDontMatch"));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      // Owners go through their own endpoint, which also creates the
      // CarOwnerProfile the onboarding checklist depends on.
      // Clients go to /api/auth/signup.
      const endpoint = isOwner ? "/api/auth/signup/owner" : "/api/auth/signup";
      const body = isOwner
        ? {
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim() || undefined,
            password,
            ownerType,
            businessName: ownerType === "COMPANY" ? businessName.trim() : undefined,
            referralCode: inviteCode.trim() || undefined,
            acceptTerms: agreed,
          }
        : {
            phone: phone.trim(),
            name: name.trim(),
            password,
            email: email.trim() || undefined,
            referralCode: inviteCode.trim() || undefined,
            acceptTerms: agreed,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.message ?? data.error ?? t("couldntCreateAccount"));
        return;
      }

      // Straight in on the password they just chose.
      const result = await signIn("phone-password", {
        phone: normalise(phone),
        password,
        redirect: false,
      });

      try {
        localStorage.removeItem(SAVED_INVITE);
      } catch {
        // Nothing to clear.
      }

      if (result?.error) {
        // The account exists either way, so send them to sign in rather than
        // leaving them stranded on a form that has already done its job.
        setError(t("accountCreatedPleaseSignIn"));
        return;
      }

      if (data.verifyPhone) {
        setConfirming(true);
        return;
      }
      carryOn();
    } catch {
      setError(tc("networkError"));
    } finally {
      setBusy(false);
    }
  }


  function carryOn() {
    router.push(isOwner ? "/owner/onboarding" : routes.dashboard);
    router.refresh();
  }

  const canRequest =
    name.trim().length >= 2 && phone.trim().length >= 10 && agreed && !busy;

  if (confirming) {
    return (
      <div className="w-full">
        <h1 className="text-[32px] font-bold leading-10 text-ink">{t("confirmYourNumber")}</h1>
        <p className="mt-1.5 text-[15px] text-ink-soft">{t("confirmYourNumberBody")}</p>
        <div className="mt-5">
          <PhoneCodeStep onDone={carryOn} />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div>
        <h1 className="text-[32px] font-bold leading-10 text-ink">
          {isOwner ? t("listYourCarOnZuriDrive") : t("createYourAccount")}
        </h1>
        <p className="mt-1.5 text-[15px] text-ink-soft">
          {isOwner ? t("ownerIntro") : t("renterIntro")}
        </p>

        {invite && (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-accent/40 bg-accent-wash p-3">
            <Gift className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
            <p className="text-sm text-ink">
              {invite.welcome
                ? t("invitedWithCredit", { name: invite.firstName, amount: invite.welcome })
                : t("invitedBy", { name: invite.firstName })}
            </p>
          </div>
        )}

          <div className="mt-5 space-y-3">
            {isOwner && (
              <div>
                <p className="mb-2 text-xs font-medium text-ink-muted">
                  {t("listingAsYourselfOrBusiness")}
                </p>
                <div className="flex gap-2">
                  {(["INDIVIDUAL", "COMPANY"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setOwnerType(option)}
                      className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                        ownerType === option
                          ? "border-brand bg-brand-wash text-brand"
                          : "border-sand-darker bg-white text-ink hover:border-ink"
                      }`}
                    >
                      {option === "INDIVIDUAL" ? t("myself") : t("aBusiness")}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isOwner && ownerType === "COMPANY" && (
              <Field label={t("businessName")} icon={Building2} htmlFor="businessName">
                <input
                  id="businessName"
                  className={input}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={t("businessNamePlaceholder")}
                />
              </Field>
            )}

            <Field
              label={
                isOwner && ownerType === "COMPANY"
                  ? t("yourFullName")
                  : t("fullName")
              }
              icon={User}
            
              htmlFor="name"
            >
              <input
                id="name"
                className={input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  isOwner && ownerType === "COMPANY"
                    ? t("personManaging")
                    : t("yourLegalName")
                }
                autoFocus
              />
            </Field>

            <Field label={t("phoneNumber")} icon={Phone} htmlFor="phone">
              <input
                id="phone"
                className={input}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t("phonePlaceholder")}
                inputMode="tel"
              />
            </Field>

            <Field label={t("emailOptional")} icon={Mail} htmlFor="email">
              <input
                id="email"
                className={input}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
              />
            </Field>

            <Field label={t("password")} icon={Lock} htmlFor="password">
              <div className="relative">
                <input
                  id="password"
                  className={`${input} pr-10`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="mt-1 text-xs text-ink-faint">{t("passwordHint")}</p>
            </Field>

            <Field label={t("confirmPassword")} icon={Lock} htmlFor="confirm">
              <input
                id="confirm"
                className={input}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
              />
            </Field>

            {invitesOn && !invite && (
              showInvite ? (
                <Field label={t("inviteCode")} icon={Gift} htmlFor="inviteCode">
                  <input
                    id="inviteCode"
                    className={`${input} uppercase`}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    maxLength={20}
                    autoCapitalize="characters"
                    autoComplete="off"
                  />
                  <p className="mt-1 text-xs text-ink-faint">{t("inviteCodeHint")}</p>
                </Field>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowInvite(true)}
                  className="text-sm font-semibold text-brand hover:underline"
                >
                  {t("haveInviteCode")}
                </button>
              )
            )}

            <label className="flex cursor-pointer items-start gap-2 text-xs text-ink-soft">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1B4332]"
              />
              <span>
                {t.rich("agreeToTerms", {
                  terms: (chunks) => (
                    <Link href="/terms" target="_blank" className="font-semibold text-brand underline">
                      {chunks}
                    </Link>
                  ),
                  privacy: (chunks) => (
                    <Link href="/privacy" target="_blank" className="font-semibold text-brand underline">
                      {chunks}
                    </Link>
                  ),
                })}
              </span>
            </label>

            {error && <ErrorBox>{error}</ErrorBox>}

            <button
              onClick={requestCode}
              disabled={!canRequest}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? t("creatingAccount") : t("createAccount")}
            </button>
          </div>
      </div>

      <p className="mt-4 text-center text-sm text-ink-soft">
        {t("alreadyHaveAccount")}{" "}
        <Link href={routes.login} className="font-semibold text-brand hover:underline">
          {t("signIn")}
        </Link>
      </p>

      <p className="mt-2 text-center text-sm text-ink-soft">
        {isOwner ? (
          <>
            {t("lookingToRent")}{" "}
            <Link href={routes.signup} className="font-semibold text-brand hover:underline">
              {t("createRenterAccount")}
            </Link>
          </>
        ) : (
          <>
            {t("haveCarToRentOut")}{" "}
            <Link href={routes.signupOwner} className="font-semibold text-brand hover:underline">
              {t("listYourCar")}
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

/** Matches the server's normalisation so sign-in finds the account. */
function normalise(phone: string) {
  const cleaned = phone.replace(/[\s\-()]/g, "");
  if (/^\+250[0-9]{9}$/.test(cleaned)) return cleaned;
  if (/^250[0-9]{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[0-9]{9}$/.test(cleaned)) return `+250${cleaned.slice(1)}`;
  return cleaned;
}

const input =
  "w-full rounded-lg border border-sand-dark bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20";

/**
 * `htmlFor` is required rather than optional: the label carried no association
 * at all before, so a screen reader announced an unlabelled box and clicking
 * the label did nothing. Making it required means a new field cannot repeat
 * that by omission.
 */
function Field({
  label,
  htmlFor,
  icon: Icon,
  children,
}: {
  label: string;
  htmlFor: string;
  icon?: React.ElementType;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink"
      >
        {Icon && <Icon className="h-3 w-3 text-ink-faint" />}
        {label}
      </label>
      {children}
    </div>
  );
}

function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-danger-bg p-2.5">
      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-danger" />
      <p className="text-xs text-danger">{children}</p>
    </div>
  );
}
