"use client";

// =============================================================================
// ZuriDrive — Login Page (/login)
// Primary flow: phone number + password → signed in
// Forgot password: phone → code by SMS → new password → signed in
// Fallback: email + password toggle (for admin users)
// Shows friendly error messages mapped from auth error codes
// =============================================================================

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import AuthShell from "@/components/auth/AuthShell";
import { Link } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { signIn, getSession } from "next-auth/react";
import { resolveLandingPath } from "@/lib/auth/landing";
import { Phone, Mail, Lock, ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { getAuthErrorMessage } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";

type LoginMode = "phone" | "email";
type PhoneStep = "signIn" | "resetRequest" | "resetConfirm";

export default function LoginPage() {
  const t = useTranslations("auth");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<LoginMode>("phone");
  const [phoneStep, setPhoneStep] = useState<PhoneStep>("signIn");

  // Phone fields
  const [phone, setPhone] = useState("");
  // Forgot password: the code from the SMS and the new password.
  const [otp, setOtp] = useState("");
  const [otpTimer, setOtpTimer] = useState(0);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordAgain, setNewPasswordAgain] = useState("");

  // Email fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Routes to the right area for whoever just signed in.
   *
   * The session has to be read back rather than assumed: the role lives on the
   * JWT, and it is the role that decides whether this person belongs in
   * /owner, /admin or /dashboard.
   */
  async function goToLanding() {
    let role: string | undefined;
    try {
      const session = await getSession();
      role = (session?.user as { role?: string } | undefined)?.role;
    } catch {
      // Fall through: resolveLandingPath copes with an unknown role.
    }
    router.push(resolveLandingPath(role, requestedUrl));
    router.refresh();
  }

  // Check for error from NextAuth redirect (e.g. suspended account)
  useEffect(() => {
    const errorCode = searchParams.get("error");
    if (errorCode) {
      setError(getAuthErrorMessage(errorCode));
    }
  }, [searchParams]);

  // OTP countdown timer
  useEffect(() => {
    if (otpTimer <= 0) return;
    const interval = setInterval(() => setOtpTimer((t) => t - 1), 1000);
    return () => clearInterval(interval);
  }, [otpTimer]);

  // What the user was trying to reach, if anything. NOT defaulted to
  // /dashboard: that is the client area, and sending an owner or admin there
  // gets them bounced straight back to the home page. The destination is
  // decided from their role once we know it - see lib/auth/landing.ts.
  const requestedUrl =
    searchParams.get("callbackUrl") ?? searchParams.get("next");

  // --------------------------------------------------------------------------
  // SIGN IN WITH PHONE + PASSWORD (primary)
  //
  // The default path. A one-time code costs money on every attempt and makes
  // the SMS provider a single point of failure for getting into the platform
  // at all; a password does neither. A code is only sent to reset a forgotten
  // password, below.
  // --------------------------------------------------------------------------
  const handlePasswordSignIn = async () => {
    setError(null);
    setIsLoading(true);

    try {
      const result = await signIn("phone-password", {
        phone,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError(getAuthErrorMessage(result.error));
        return;
      }

      await goToLanding();
    } catch {
      setError(t("signInFailed"));
    } finally {
      setIsLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // FORGOT PASSWORD: text a code to the number
  // --------------------------------------------------------------------------
  const handleSendResetCode = async () => {
    setError(null);
    setIsLoading(true);

    try {
      const res = await fetch(ROUTES.api.otpRequest, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message ?? getAuthErrorMessage(data.error));
        return;
      }

      setDevOtp(data.devOtp ?? null);
      setOtp("");
      setPhoneStep("resetConfirm");
      setOtpTimer(300); // 5 minutes countdown
    } catch {
      setError(t("somethingWentWrong"));
    } finally {
      setIsLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // FORGOT PASSWORD: the code back, a new password, signed in
  // --------------------------------------------------------------------------
  const handleResetPassword = async () => {
    setError(null);
    if (newPassword.length < 8) {
      setError(t("passwordTooShort"));
      return;
    }
    if (newPassword !== newPasswordAgain) {
      setError(t("passwordsDontMatch"));
      return;
    }
    setIsLoading(true);

    try {
      const res = await fetch(ROUTES.api.passwordReset, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code: otp, password: newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("somethingWentWrong"));
        return;
      }

      const result = await signIn("phone-password", {
        phone: data.phone ?? phone,
        password: newPassword,
        redirect: false,
      });
      if (result?.error) {
        setError(getAuthErrorMessage(result.error));
        return;
      }

      await goToLanding();
    } catch {
      setError(t("somethingWentWrong"));
    } finally {
      setIsLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // EMAIL + PASSWORD SIGN IN
  // --------------------------------------------------------------------------
  const handleEmailSignIn = async () => {
    setError(null);
    setIsLoading(true);

    try {
      const result = await signIn("email-password", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError(getAuthErrorMessage(result.error));
        return;
      }

      await goToLanding();
    } catch {
      setError("Sign-in failed. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <AuthShell photo="/images/photos/rav4-hills.jpg" headline={t("panelTitle")} points={[t("panelPoint1"), t("panelPoint2")]}>
        <div className="animate-[fadeIn_0.2s_ease]">
          {/* Heading */}
          <div className="mb-6">
            <h1 className="mb-2 text-[32px] font-bold leading-10 text-ink">
              {mode === "phone" && phoneStep !== "signIn" ? t("resetTitle") : t("welcomeBack")}
            </h1>
            <p className="text-[15px] text-ink-soft">
              {mode === "phone" && phoneStep === "resetRequest"
                ? t("resetIntro")
                : mode === "phone" && phoneStep === "resetConfirm"
                ? t("resetCodeSent", { phone })
                : mode === "phone"
                  ? t("signInWithPhonePassword")
                  : t("signInWithEmailPassword")}
            </p>
          </div>

          {/* Error message */}
          {/* The error box's three hex literals were already tokens —
              danger-bg, danger-soft and danger — just written out longhand. */}
          {error && (
            <div className="mb-5 rounded-2xl border border-danger-soft bg-danger-bg px-4 py-3 text-fluid-sm leading-normal text-danger">
              {error}
            </div>
          )}

          {/* ---- PHONE + PASSWORD, AND FORGOT PASSWORD ---- */}
          {mode === "phone" && (
            <>
              {phoneStep === "signIn" ? (
                <div>
                  <label htmlFor="login-phone" className="input-label">{t("phoneNumber")}</label>
                  <div className="relative">
                    <Phone size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
                    <input id="login-phone"
                      type="tel"
                      className="input pl-11"
                      placeholder={t("phonePlaceholder")}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <p className="mt-2 text-fluid-xs text-ink-faint">
                    {t("rwandanNumbers")}
                  </p>

                  <div className="mt-4">
                    <label htmlFor="login-password" className="input-label">{t("password")}</label>
                    <div className="relative">
                      <Lock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
                      <input id="login-password"
                        type={showPassword ? "text" : "password"}
                        className="input px-11"
                        placeholder={t("passwordPlaceholder")}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handlePasswordSignIn()}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-soft"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={handlePasswordSignIn}
                    disabled={isLoading || phone.length < 9 || password.length < 1}
                    className="btn btn-primary btn-lg mt-5 w-full justify-center"
                  >
                    {isLoading ? <><Loader2 size={16} className="spin" /> {t("signingIn")}</> : t("signIn")}
                  </button>

                  <button
                    onClick={() => { setPhoneStep("resetRequest"); setError(null); }}
                    disabled={isLoading}
                    className="mt-4 w-full bg-none text-sm font-semibold text-brand hover:underline"
                  >
                    {t("forgotPassword")}
                  </button>
                </div>
              ) : phoneStep === "resetRequest" ? (
                <div>
                  <button
                    onClick={() => { setPhoneStep("signIn"); setError(null); }}
                    className="mb-4 flex cursor-pointer items-center gap-1.5 border-none bg-none p-0 font-sans text-fluid-sm text-ink-soft"
                  >
                    <ArrowLeft size={14} /> {t("backToSignIn")}
                  </button>
                  <label htmlFor="reset-phone" className="input-label">{t("phoneNumber")}</label>
                  <div className="relative">
                    <Phone size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
                    <input id="reset-phone"
                      type="tel"
                      className="input pl-11"
                      placeholder={t("phonePlaceholder")}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && phone.length >= 9 && handleSendResetCode()}
                      autoFocus
                    />
                  </div>
                  <button
                    onClick={handleSendResetCode}
                    disabled={isLoading || phone.length < 9}
                    className="btn btn-primary btn-lg mt-5 w-full justify-center"
                  >
                    {isLoading ? <><Loader2 size={16} className="spin" /> {t("sendingCode")}</> : t("sendCode")}
                  </button>
                </div>
              ) : (
                <div>
                  <button
                    onClick={() => { setPhoneStep("resetRequest"); setOtp(""); setError(null); }}
                    className="mb-4 flex cursor-pointer items-center gap-1.5 border-none bg-none p-0 font-sans text-fluid-sm text-ink-soft"
                  >
                    <ArrowLeft size={14} /> {t("changeNumber")}
                  </button>

                  <label htmlFor="login-code" className="input-label">{t("sixDigitCode")}</label>
                  {devOtp && <p className="mb-1 text-xs text-ink-soft">Dev code: {devOtp}</p>}
                  <input id="login-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    className="input text-2xl text-center font-bold tracking-[0.3em]"
                    placeholder={t("sixDigitCodePlaceholder")}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    autoFocus
                    maxLength={6}
                  />

                  {/* Timer */}
                  <div className="mt-3 flex items-center justify-between text-fluid-sm text-ink-soft">
                    <span>
                      {otpTimer > 0
                        ? t("codeExpiresIn", { time: formatTimer(otpTimer) })
                        : t("codeExpired")}
                    </span>
                    {otpTimer === 0 && (
                      <button
                        onClick={handleSendResetCode}
                        disabled={isLoading}
                        className="cursor-pointer border-none bg-none font-sans text-fluid-sm font-semibold text-brand"
                      >
                        {t("resend")}
                      </button>
                    )}
                  </div>

                  <div className="mt-4">
                    <label htmlFor="reset-password" className="input-label">{t("newPassword")}</label>
                    <input id="reset-password"
                      type={showPassword ? "text" : "password"}
                      className="input"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                    <p className="mt-1 text-fluid-xs text-ink-faint">{t("passwordHint")}</p>
                  </div>
                  <div className="mt-4">
                    <label htmlFor="reset-password-again" className="input-label">{t("confirmNewPassword")}</label>
                    <input id="reset-password-again"
                      type={showPassword ? "text" : "password"}
                      className="input"
                      autoComplete="new-password"
                      value={newPasswordAgain}
                      onChange={(e) => setNewPasswordAgain(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && otp.length === 6 && handleResetPassword()}
                    />
                  </div>

                  <button
                    onClick={handleResetPassword}
                    disabled={isLoading || otp.length !== 6 || !newPassword}
                    className="btn btn-primary btn-lg mt-5 w-full justify-center"
                  >
                    {isLoading ? <><Loader2 size={16} className="spin" /> {t("signingIn")}</> : t("setPasswordAndSignIn")}
                  </button>
                </div>
              )}
            </>
          )}

          {/* ---- EMAIL + PASSWORD FLOW ---- */}
          {mode === "email" && (
            <div>
              <div className="mb-4">
                <label htmlFor="login-email" className="input-label">{t("emailAddress")}</label>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
                  <input id="login-email"
                    type="email"
                    className="input pl-11"
                    placeholder={t("emailPlaceholder")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              <div className="mb-5">
                <label htmlFor="login-email-password" className="input-label">{t("password")}</label>
                <div className="relative">
                  <input id="login-email-password"
                    type={showPassword ? "text" : "password"}
                    className="input pr-12"
                    placeholder={t("passwordPlaceholder")}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEmailSignIn()}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 cursor-pointer border-none bg-none p-0 text-ink-soft"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                onClick={handleEmailSignIn}
                disabled={isLoading || !email || !password}
                className="btn btn-primary btn-lg w-full justify-center"
              >
                {isLoading ? <><Loader2 size={16} /> {t("signingIn")}</> : t("signIn")}
              </button>
            </div>
          )}

          {/* Toggle mode */}
          <div className="mt-6 border-t border-sand-dark pt-5 text-center">
            <button
              onClick={() => { setMode(mode === "phone" ? "email" : "phone"); setError(null); setPhoneStep("signIn"); }}
              className="mx-auto flex cursor-pointer items-center gap-1.5 border-none bg-none font-sans text-fluid-sm font-semibold text-brand"
            >
              {mode === "phone" ? <><Mail size={14} /> {t("signInWithEmailInstead")}</> : <><Phone size={14} /> {t("signInWithPhoneInstead")}</>}
            </button>
          </div>

          {/* Sign up link */}
          <p className="mt-4 text-center text-fluid-sm text-ink-soft">
            {t("noAccount")}{" "}
            <Link href={ROUTES.signup} className="font-semibold text-brand">
              {t("signUpFree")}
            </Link>
          </p>
        </div>
    </AuthShell>
  );
}
