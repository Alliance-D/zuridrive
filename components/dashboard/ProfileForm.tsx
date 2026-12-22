"use client";

/**
 * ProfileForm — Interactive profile editor.
 * Handles: name, phone (a new number is confirmed with a code), email, national ID,
 * driver license number + photo upload, profile photo upload.
 * All uploads go to Cloudinary via /api/upload.
 * A new phone number is checked as free and, once SMS is set up, confirmed
 * with a code sent to it before it replaces the old one (POST /api/me/phone).
 * Inline validation with human-friendly error messages.
 */

import { useState, useRef, useTransition } from "react";
import { useTranslations } from "next-intl";
import { PhoneNumberEditor } from "@/components/auth/PhoneNumberEditor";
import Image from "next/image";
import {
  User, Phone, Mail, CreditCard, Car,
  Upload, CheckCircle2, AlertCircle,
  Loader2, Camera,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ProfileData {
  name:                  string;
  phone:                 string;
  email:                 string;
  profilePhotoUrl:       string;
}

interface ProfileFormProps {
  userId:      string;
  initialData: ProfileData;
  /** Already formatted on the server — see the note in the profile page. */
  memberSince: string;
  /** SMS is set up and this number has not been confirmed with a code yet. */
  phoneUnconfirmed?: boolean;
}

// ─── Inline field component ───────────────────────────────────────────────────

function Field({
  label, icon: Icon, children, hint, error,
}: {
  label:    string;
  icon:     React.ElementType;
  children: React.ReactNode;
  hint?:    string;
  error?:   string;
}) {
  return (
    <div>
      {/* Control inside the label, so it is named for screen readers. */}
      <label className="block">
        <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <Icon className="h-3.5 w-3.5 text-brand" />
          {label}
        </span>
        {children}
      </label>
      {error && (
        <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
          <AlertCircle className="h-3 w-3 flex-shrink-0" />
          {error}
        </p>
      )}
      {hint && !error && (
        <p className="mt-1 text-xs text-ink-faint">{hint}</p>
      )}
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-sand-dark bg-white px-3.5 py-2.5 text-sm text-ink " +
  "placeholder:text-sand-mute focus:border-brand focus:outline-none focus:ring-2 " +
  "focus:ring-brand/15 transition-colors disabled:bg-bone disabled:text-ink-faint";

// ─── Upload helper (calls /api/upload) ────────────────────────────────────────

async function uploadToCloudinary(
  file: File,
  folder: string
): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("folder", folder);

  const res = await fetch("/api/upload", { method: "POST", body: form });
  // Module scope — no translator. The caller turns this into text.
  if (!res.ok) throw new Error("UPLOAD_FAILED");
  const { url } = await res.json();
  return url as string;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ProfileForm({
  userId,
  initialData,
  memberSince,
  phoneUnconfirmed = false,
}: ProfileFormProps) {
  const t = useTranslations("dashboard");
  const tc = useTranslations("common");
  const [data,   setData]   = useState<ProfileData>(initialData);
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileData, string>>>({});
  const [saved,  setSaved]  = useState(false);
  const [globalError, setGlobalError] = useState("");

  // Upload states
  const [profileUploading, setProfileUploading] = useState(false);

  const [isPending, startTransition] = useTransition();

  const profileInputRef = useRef<HTMLInputElement>(null);

  // ── Validation ─────────────────────────────────────────────────────────────

  function validate(): boolean {
    const errs: typeof errors = {};
    if (!data.name.trim())          errs.name = t("errNameRequired");
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))
      errs.email = t("errValidEmail");
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  // ── Handle profile photo upload ────────────────────────────────────────────

  async function handleProfilePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setGlobalError(t("errPhotoTooBig"));
      return;
    }
    setProfileUploading(true);
    setGlobalError("");
    try {
      const url = await uploadToCloudinary(file, "zuridrive/profiles");
      setData((d) => ({ ...d, profilePhotoUrl: url }));
    } catch {
      setGlobalError(t("errPhotoUpload"));
    } finally {
      setProfileUploading(false);
    }
  }

  // ── Handle license photo upload ────────────────────────────────────────────


  // ── Save profile ───────────────────────────────────────────────────────────

  function handleSave() {
    if (!validate()) return;
    setGlobalError("");
    setSaved(false);

    startTransition(async () => {
      try {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message ?? "Save failed");
        }
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      } catch (err: any) {
        setGlobalError(
          err.message === "Save failed"
            ? t("errCouldntSave")
            : err.message
        );
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────

  const memberSinceStr = memberSince;

  return (
    <div className="space-y-5">

      {/* ── Profile Photo Card ─────────────────────────────────────────── */}
      <div className="border border-sand-dark rounded-[1.25rem] bg-white p-6">
        <div className="flex items-center gap-5">
          {/* Avatar */}
          <div className="relative flex-shrink-0">
            <div className="h-20 w-20 overflow-hidden rounded-full bg-sand ring-2 ring-sand-dark">
              {data.profilePhotoUrl ? (
                <Image
                  src={data.profilePhotoUrl}
                  alt={t("profilePhoto")}
                  width={80}
                  height={80}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <User className="h-8 w-8 text-ink-faint" />
                </div>
              )}
            </div>
            {/* Upload overlay */}
            <button
              onClick={() => profileInputRef.current?.click()}
              disabled={profileUploading}
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white shadow hover:bg-brand-light transition-colors disabled:opacity-60"
              aria-label={t("changeProfilePhoto")}
            >
              {profileUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              ref={profileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleProfilePhoto}
            />
          </div>

          {/* Name + member since */}
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-ink">
              {data.name || t("yourNamePlaceholder")}
            </h2>
            <p className="text-sm text-ink-soft">{t("memberSince", { date: memberSinceStr })}</p>
            <p className="mt-1 text-xs text-ink-faint">{t("photoLimits")}</p>
          </div>
        </div>
      </div>

      {/* ── Personal Info Card ─────────────────────────────────────────── */}
      <div className="border border-sand-dark rounded-[1.25rem] bg-white p-6">
        <h3 className="mb-5 text-sm font-semibold text-ink">{t("personalInformation")}</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Full name */}
          <Field label={t("fullName")} icon={User} error={errors.name}>
            <input
              type="text"
              value={data.name}
              placeholder={t("yourFullLegalName")}
              onChange={(e) => setData((d) => ({ ...d, name: e.target.value }))}
              className={inputCls}
            />
          </Field>

          {/* Email */}
          <Field
            label={t("emailAddress")}
            icon={Mail}
            hint={t("emailOptionalReceipts")}
            error={errors.email}
          >
            <input
              type="email"
              value={data.email}
              placeholder={t("emailPlaceholder")}
              onChange={(e) => setData((d) => ({ ...d, email: e.target.value }))}
              className={inputCls}
            />
          </Field>


        </div>

        {/* ── Phone number (changed with a code) ───────────────────────── */}
        <div className="mt-4">
          {/* Not inside a wrapping label: the editor has its own buttons and fields. */}
          <label
            htmlFor="profile-phone"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted"
          >
            <Phone className="h-3.5 w-3.5 text-brand" />
            {t("phoneNumber")}
          </label>
          <PhoneNumberEditor
            inputId="profile-phone"
            phone={data.phone}
            unconfirmed={phoneUnconfirmed}
            inputClassName={inputCls}
            onChanged={(phone) => setData((d) => ({ ...d, phone }))}
          />
          <p className="mt-1 text-xs text-ink-faint">{t("phoneRequiresOtp")}</p>
        </div>
      </div>


      {/* ── Save Bar ──────────────────────────────────────────────────── */}
      <div className="sticky bottom-4 flex items-center justify-between rounded-2xl border border-sand-dark bg-white p-4 shadow-lg">
        {globalError ? (
          <p className="flex items-center gap-1.5 text-sm text-red-600">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            {globalError}
          </p>
        ) : saved ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-600">
            <CheckCircle2 className="h-4 w-4" />
            {t("profileSaved")}
          </p>
        ) : (
          <p className="text-xs text-ink-faint">{t("changesSaved")}</p>
        )}

        <button
          onClick={handleSave}
          disabled={isPending || profileUploading}
          className="flex items-center gap-2 rounded-full bg-brand px-6 py-2.5 text-sm font-semibold text-white shadow hover:bg-brand-light active:scale-95 transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isPending ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> {t("saving")}</>
          ) : (
            t("saveChanges")
          )}
        </button>
      </div>
    </div>
  );
}
