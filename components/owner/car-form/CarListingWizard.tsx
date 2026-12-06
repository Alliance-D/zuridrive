"use client";

/**
 * CarListingWizard — 5-step car listing flow.
 *
 * Steps: Basics → Photos → Pricing → Availability → Fuel & pickup
 *
 * Validation happens per step so owners can't advance past a mistake, and the
 * whole payload is posted once at the end to /api/owner/cars, which creates
 * the car and all its related rows in a single transaction.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslations, useLocale } from "next-intl";
import PriceFields, { toStored, type PerDayPrices } from "@/components/owner/PriceFields";
import { AvailabilityCalendar, NoticeSelect, WeekdayPicker } from "@/components/owner/AvailabilityCalendar";
import { EVERY_DAY } from "@/lib/booking/weekdays";
import { useRouter } from "@/i18n/navigation";
import { currencyCode, formatMoney } from '@/lib/currency';
import {
  Car,
  Camera,
  Wallet,
  CalendarDays,
  Fuel,
  Check,
  ChevronLeft,
  ChevronRight,
  Upload,
  X,
  Loader2,
  AlertCircle,
} from "lucide-react";

// Keys, not text — module scope has no translator.
const STEPS = [
  { n: 1, labelKey: "stepBasics", icon: Car },
  { n: 2, labelKey: "stepPhotos", icon: Camera },
  { n: 3, labelKey: "stepPricing", icon: Wallet },
  { n: 4, labelKey: "stepAvailability", icon: CalendarDays },
  { n: 5, labelKey: "stepFuelPickup", icon: Fuel },
];

/** The side note for each step, as [title, body] keys. */
const TIPS = [
  ["tip1Title", "tip1Body"],
  ["tip2Title", "tip2Body"],
  ["tip3Title", "tip3Body"],
  ["tip4Title", "tip4Body"],
  ["tip5Title", "tip5Body"],
] as const;

const MIN_PHOTOS = 3;

interface Neighborhood {
  id: string;
  name: string;
}

interface FormState {
  make: string;
  model: string;
  year: string;
  color: string;
  licensePlate: string;
  category: string;
  fuelType: string;
  transmission: string;
  seatingCapacity: string;

  photos: { url: string; publicId: string }[];

  /** Per-day prices; see components/owner/PriceFields. */
  prices: PerDayPrices;
  driverEnabled: boolean;
  driverSurchargePerDay: string;
  depositEnabled: boolean;
  depositAmount: string;

  minBookingDays: string;
  /** Open weekdays, bitmask (bit 0 = Sunday). */
  availableWeekdays: number;
  /** Hours of notice needed before a pickup (lib/booking/notice). */
  minNoticeHours: number;
  /** Kigali day keys the owner has blocked, e.g. "2026-12-24". */
  blockedDays: string[];
  deliverAnywhere: boolean;
  deliveryFee: string;

  fuelPolicyType: string;
  refuelingFee: string;
  locationName: string;
  locationNeighborhoodId: string;
}

const INITIAL: FormState = {
  make: "", model: "", year: "", color: "", licensePlate: "",
  category: "ECONOMY", fuelType: "PETROL", transmission: "MANUAL",
  seatingCapacity: "5",
  photos: [],
  prices: { dayInCity: "", dayOutsideCity: "", weekInCity: "", weekOutsideCity: "", month: "" },
  driverEnabled: false, driverSurchargePerDay: "",
  depositEnabled: true, depositAmount: "",
  minBookingDays: "1", availableWeekdays: EVERY_DAY, minNoticeHours: 0, blockedDays: [],
  deliverAnywhere: false, deliveryFee: "",
  fuelPolicyType: "FULL_TO_FULL", refuelingFee: "",
  locationName: "", locationNeighborhoodId: "",
};

export default function CarListingWizard({
  neighborhoods,
  commissionRatePercent,
}: {
  neighborhoods: Neighborhood[];
  /** This owner's rate today — their plan's, or the platform default. */
  commissionRatePercent: number;
}) {
  const t = useTranslations("carForm");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(INITIAL);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [restoring, setRestoring] = useState(true);
  // Set once the listing is published, so unmount does not re-save a draft for
  // a listing that no longer needs one.
  const finished = useRef(false);

  // ── Draft: pick up where the owner left off ───────────────────────────────
  //
  // Everything lived in browser memory until the final submit, so a dead
  // battery or a mistapped back button lost five steps of work and up to ten
  // uploaded photos. The photos themselves are already on Cloudinary by this
  // point — it was only the record of them that was fragile.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/owner/cars/draft");
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data.draft) return;
        setForm((current) => ({ ...current, ...upgradeDraft(data.draft.form) }));
        setStep(data.draft.step ?? 1);
        setSavedAt(new Date(data.draft.savedAt));
      } catch {
        // A draft that will not load is not worth blocking the form over.
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Saved when the owner moves between steps rather than on a timer.
   *
   * A 60-second timer writes half-typed fields and costs a request a minute
   * per owner for the whole time the form is open. Step boundaries are where
   * the work is actually complete, and they are the points someone is likely
   * to stop at.
   */
  const saveDraft = useCallback(
    async (formNow: FormState, stepNow: number) => {
      if (finished.current) return;
      try {
        const res = await fetch("/api/owner/cars/draft", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ form: formNow, step: stepNow }),
        });
        if (res.ok) setSavedAt(new Date((await res.json()).savedAt));
      } catch {
        // Silent: a failed save must never interrupt someone mid-listing. The
        // banner simply keeps showing the last time that did work.
      }
    },
    [],
  );

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  }

  // ── Per-step validation ──────────────────────────────────────────────────
  function validateStep(n: number): boolean {
    const e: Record<string, string> = {};
    const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

    if (n === 1) {
      if (!form.make.trim()) e.make = t("required");
      if (!form.model.trim()) e.model = t("required");
      const y = num(form.year);
      if (!Number.isFinite(y) || y < 1980 || y > new Date().getFullYear() + 1)
        e.year = t("enterValidYear");
      if (!form.color.trim()) e.color = t("required");
      if (form.licensePlate.trim().length < 3) e.licensePlate = t("required");
      const seats = num(form.seatingCapacity);
      if (!Number.isFinite(seats) || seats < 1) e.seatingCapacity = t("required");
    }

    if (n === 2 && form.photos.length < MIN_PHOTOS) {
      e.photos = t("addAtLeastPhotos", { count: MIN_PHOTOS });
    }

    if (n === 3) {
      for (const key of ["dayInCity", "dayOutsideCity", "weekInCity", "weekOutsideCity", "month"] as const) {
        const v = num(form.prices[key]);
        if (!Number.isFinite(v) || v < 1) e[`price_${key}`] = t("required");
      }
      if (form.driverEnabled && !(num(form.driverSurchargePerDay) >= 0))
        e.driverSurchargePerDay = t("setDailySurcharge");
      if (form.depositEnabled && !(num(form.depositAmount) > 0))
        e.depositAmount = t("setDepositAmount");
    }

    if (n === 4) {
      const d = num(form.minBookingDays);
      if (!Number.isFinite(d) || d < 1) e.minBookingDays = t("mustBeAtLeastOne");
      if (form.deliverAnywhere && !(num(form.deliveryFee) >= 0))
        e.deliveryFee = t("setDeliveryFee");
    }

    if (n === 5) {
      if (form.fuelPolicyType === "FULL_TO_FULL" && !(num(form.refuelingFee) >= 0))
        e.refuelingFee = t("setRefuelFee");
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function next() {
    if (!validateStep(step)) return;
    const to = Math.min(5, step + 1);
    setStep(to);
    void saveDraft(form, to);
  }
  function goTo(n: number) {
    if (n >= step) return;
    setStep(n);
    void saveDraft(form, n);
  }
  function back() {
    const to = Math.max(1, step - 1);
    setStep(to);
    void saveDraft(form, to);
  }

  // ── Photo upload ─────────────────────────────────────────────────────────
  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setUploading(true);
    // Counted here rather than read from `form`, which is the value from
    // before this handler started and does not grow as photos are added.
    let count = form.photos.length;
    try {
      for (const file of files) {
        if (count >= 12) break;

        const fd = new FormData();
        fd.append("file", file);
        fd.append("folder", "car_photos");

        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await res.json();

        if (!res.ok) {
          setErrors((prev) => ({ ...prev, photos: data.error ?? t("uploadFailed") }));
          break;
        }

        setForm((f) => ({
          ...f,
          photos: [...f.photos, { url: data.url, publicId: data.publicId ?? "" }],
        }));
        count++;
        // "Add at least 3 photos" stayed up after the third one arrived,
        // because nothing cleared it until the owner pressed Continue again.
        if (count >= MIN_PHOTOS) {
          setErrors((prev) => {
            const next = { ...prev };
            delete next.photos;
            return next;
          });
        }
      }
    } catch {
      setErrors((prev) => ({ ...prev, photos: t("uploadFailedRetry") }));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function removePhoto(index: number) {
    setForm((f) => ({ ...f, photos: f.photos.filter((_, i) => i !== index) }));
  }

  // ── Submit ───────────────────────────────────────────────────────────────
  async function submit() {
    if (!validateStep(5)) return;

    setSubmitting(true);
    setSubmitError(null);

    const payload = {
      make: form.make.trim(),
      model: form.model.trim(),
      year: Number(form.year),
      color: form.color.trim(),
      licensePlate: form.licensePlate.trim().toUpperCase(),
      category: form.category,
      fuelType: form.fuelType,
      transmission: form.transmission,
      seatingCapacity: Number(form.seatingCapacity),
      photos: form.photos,
      ...toStored(form.prices),
      driverEnabled: form.driverEnabled,
      driverSurchargePerDay: form.driverEnabled
        ? Number(form.driverSurchargePerDay)
        : undefined,
      depositEnabled: form.depositEnabled,
      depositAmount: form.depositEnabled ? Number(form.depositAmount) : undefined,
      minBookingDays: Number(form.minBookingDays),
      availableWeekdays: form.availableWeekdays,
      minNoticeHours: form.minNoticeHours,
      blockedDays: form.blockedDays,
      deliverAnywhere: form.deliverAnywhere,
      deliveryFee: form.deliverAnywhere ? Number(form.deliveryFee) : undefined,
      fuelPolicyType: form.fuelPolicyType,
      refuelingFee:
        form.fuelPolicyType === "FULL_TO_FULL"
          ? Number(form.refuelingFee)
          : undefined,
      locations: form.locationName.trim()
        ? [
            {
              name: form.locationName.trim(),
              neighborhoodId: form.locationNeighborhoodId || undefined,
            },
          ]
        : [],
    };

    try {
      const res = await fetch("/api/owner/cars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        setSubmitError(data.error ?? t("somethingWentWrong"));
        return;
      }

      // Published: the draft has done its job and must not reappear next time
      // the owner opens the wizard.
      finished.current = true;
      await fetch("/api/owner/cars/draft", { method: "DELETE" }).catch(() => {});

      router.push("/owner/fleet?submitted=1");
      router.refresh();
    } catch {
      setSubmitError(tc("networkError"));
    } finally {
      setSubmitting(false);
    }
  }

  const currentStep = STEPS[step - 1];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] text-ink-soft">
          {t("stepOf", { n: step, total: STEPS.length, label: t(currentStep.labelKey) })}
        </p>
        {/* Saved-state line. The point of a draft is the confidence to close
            the tab, and that only works if the owner can see it happened. */}
        {savedAt && !restoring && (
          <p className="text-sm font-semibold text-brand" role="status">
            {t("draftSaved", {
              time: savedAt.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
            })}
          </p>
        )}
      </div>

      {/* ── Step indicator ────────────────────────────────────────────── */}
      <ol className="grid grid-cols-5 gap-2">
        {STEPS.map((s) => {
          const done = step > s.n;
          const current = step === s.n;
          return (
            <li key={s.n} aria-current={current ? "step" : undefined}>
              {/* Finished steps are links back, so a change doesn't mean
                  clicking Back through every step in between. */}
              <button
                type="button"
                disabled={!done || submitting}
                onClick={() => goTo(s.n)}
                className="group block w-full text-left disabled:cursor-default"
                aria-label={done ? t("goBackTo", { label: t(s.labelKey) }) : undefined}
              >
                <div className={`h-1.5 rounded-full ${done ? "bg-brand" : current ? "bg-accent" : "bg-sand-dark"}`} />
                <span
                  className={`mt-1.5 hidden text-[13px] sm:block ${
                    current ? "font-bold text-ink" : done ? "font-semibold text-brand group-hover:underline" : "text-ink-soft"
                  }`}
                >
                  {s.n}. {t(s.labelKey)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
      <div className="border border-sand-dark rounded-[1.25rem] bg-white p-5">
        {/* ── Step 1: Basics ─────────────────────────────────────────── */}
        {step === 1 && (
          <div className="space-y-4">
            <StepHeader
              title={t("tellUsAboutCar")}
              subtitle={t("detailsAppear")}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("make")} error={errors.make}>
                <input
                  className={inputCls(errors.make)}
                  value={form.make}
                  onChange={(e) => update("make", e.target.value)}
                  placeholder={t("makePlaceholder")}
                />
              </Field>
              <Field label={t("model")} error={errors.model}>
                <input
                  className={inputCls(errors.model)}
                  value={form.model}
                  onChange={(e) => update("model", e.target.value)}
                  placeholder={t("modelPlaceholder")}
                />
              </Field>
              <Field label={t("year")} error={errors.year}>
                <input
                  className={inputCls(errors.year)}
                  value={form.year}
                  onChange={(e) => update("year", e.target.value)}
                  inputMode="numeric"
                  placeholder={t("yearPlaceholder")}
                />
              </Field>
              <Field label={t("colour")} error={errors.color}>
                <input
                  className={inputCls(errors.color)}
                  value={form.color}
                  onChange={(e) => update("color", e.target.value)}
                  placeholder={t("colourPlaceholder")}
                />
              </Field>
              <Field label={t("numberPlate")} error={errors.licensePlate}>
                <input
                  className={inputCls(errors.licensePlate)}
                  value={form.licensePlate}
                  onChange={(e) => update("licensePlate", e.target.value)}
                  placeholder={t("platePlaceholder")}
                />
              </Field>
              <Field label={t("seats")} error={errors.seatingCapacity}>
                <input
                  className={inputCls(errors.seatingCapacity)}
                  value={form.seatingCapacity}
                  onChange={(e) => update("seatingCapacity", e.target.value)}
                  inputMode="numeric"
                />
              </Field>
              <Field label={t("category")}>
                <select
                  className={inputCls()}
                  value={form.category}
                  onChange={(e) => update("category", e.target.value)}
                >
                  {["ECONOMY", "SUV", "LUXURY", "VAN", "MINIBUS"].map((c) => (
                    <option key={c} value={c}>
                      {title(c)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("fuelType")}>
                <select
                  className={inputCls()}
                  value={form.fuelType}
                  onChange={(e) => update("fuelType", e.target.value)}
                >
                  {["PETROL", "DIESEL", "ELECTRIC", "HYBRID"].map((c) => (
                    <option key={c} value={c}>
                      {title(c)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("transmission")}>
                <select
                  className={inputCls()}
                  value={form.transmission}
                  onChange={(e) => update("transmission", e.target.value)}
                >
                  {["MANUAL", "AUTOMATIC"].map((c) => (
                    <option key={c} value={c}>
                      {title(c)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
        )}

        {/* ── Step 2: Photos ─────────────────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-4">
            <StepHeader
              title={t("addPhotos")}
              subtitle={t("photosSubtitle", { count: MIN_PHOTOS })}
            />

            {form.photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {form.photos.map((p, i) => (
                  <div
                    key={p.url + i}
                    className="relative aspect-video overflow-hidden rounded-lg bg-sand"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt="" className="h-full w-full object-cover" />
                    {i === 0 && (
                      <span className="absolute left-1 top-1 rounded bg-brand px-1.5 py-0.5 text-[9px] font-bold text-white">
                        {t("cover")}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removePhoto(i)}
                      className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                      aria-label={t("removePhoto")}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-sand-dark p-6 hover:border-brand">
              {uploading ? (
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
              ) : (
                <Upload className="h-6 w-6 text-ink-faint" />
              )}
              <span className="text-sm font-medium text-ink-muted">
                {uploading ? "Uploading…" : "Choose photos"}
              </span>
              <span className="text-xs text-ink-faint">
                {t("photoLimits", { count: form.photos.length, max: 12 })}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handlePhotoUpload}
                disabled={uploading || form.photos.length >= 12}
                className="hidden"
              />
            </label>

            {errors.photos && <ErrorText>{errors.photos}</ErrorText>}
          </div>
        )}

        {/* ── Step 3: Pricing ────────────────────────────────────────── */}
        {step === 3 && (
          <div className="space-y-4">
            <StepHeader
              title={t("setYourRates")}
              subtitle={t("ratesNote")}
            />

            <PriceFields
              value={form.prices}
              onChange={(k, v) => update("prices", { ...form.prices, [k]: v })}
              errors={{
                dayInCity: errors.price_dayInCity,
                dayOutsideCity: errors.price_dayOutsideCity,
                weekInCity: errors.price_weekInCity,
                weekOutsideCity: errors.price_weekOutsideCity,
                month: errors.price_month,
              }}
            />

            <Toggle
              label={t("offerADriver")}
              description={t("chargedPerDay")}
              checked={form.driverEnabled}
              onChange={(v) => update("driverEnabled", v)}
            />
            {form.driverEnabled && (
              <Field label={t("driverSurchargePerDay")} error={errors.driverSurchargePerDay}>
                <MoneyInput
                  value={form.driverSurchargePerDay}
                  onChange={(v) => update("driverSurchargePerDay", v)}
                  error={errors.driverSurchargePerDay}
                />
              </Field>
            )}

            <Toggle
              label={t("requireDeposit")}
              description={t("depositNote")}
              checked={form.depositEnabled}
              onChange={(v) => update("depositEnabled", v)}
            />
            {form.depositEnabled && (
              <Field label={t("depositAmount")} error={errors.depositAmount}>
                <MoneyInput
                  value={form.depositAmount}
                  onChange={(v) => update("depositAmount", v)}
                  error={errors.depositAmount}
                />
              </Field>
            )}

            {Number(form.prices.dayInCity) > 0 && (() => {
              const rental = Number(form.prices.dayInCity) * 3;
              const commission = Math.round((rental * commissionRatePercent) / 100);
              return (
                <div className="rounded-xl bg-bone p-3 text-xs">
                  <p className="font-semibold text-ink">{t("earningsPreviewTitle")}</p>
                  <p className="mt-1 text-ink-soft">
                    {t.rich("earningsPreviewLine", {
                      rental: formatMoney(rental),
                      commission: formatMoney(commission),
                      rate: commissionRatePercent,
                      earnings: formatMoney(rental - commission),
                      strong: (chunks) => <strong className="text-brand">{chunks}</strong>,
                    })}
                  </p>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── Step 4: Availability ───────────────────────────────────── */}
        {step === 4 && (
          <div className="space-y-4">
            <StepHeader
              title={t("availabilityDelivery")}
              subtitle={t("blockDatesLater")}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={t("minBookingLength")}
                error={errors.minBookingDays}
              >
                <input
                  className={inputCls(errors.minBookingDays)}
                  value={form.minBookingDays}
                  onChange={(e) => update("minBookingDays", e.target.value)}
                  inputMode="numeric"
                />
              </Field>
              <Field label={t("noticeLabel")}>
                <NoticeSelect
                  id="notice"
                  value={form.minNoticeHours}
                  onChange={(h) => update("minNoticeHours", h)}
                />
              </Field>
            </div>

            <div>
              <p className="text-sm font-semibold text-ink">{t("openDaysLabel")}</p>
              <p className="mb-2 text-xs text-ink-soft">{t("openDaysHint")}</p>
              <WeekdayPicker
                value={form.availableWeekdays}
                onChange={(m) => update("availableWeekdays", m)}
              />
            </div>

            <div className="rounded-xl border border-sand-dark p-4">
              <p className="text-sm font-semibold text-ink">{t("blockDaysLabel")}</p>
              <p className="mb-3 text-xs text-ink-soft">{t("blockDaysHint")}</p>
              <AvailabilityCalendar
                openWeekdays={form.availableWeekdays}
                blocked={new Set(form.blockedDays)}
                onToggle={(day, block) =>
                  update(
                    "blockedDays",
                    block ? [...form.blockedDays, day] : form.blockedDays.filter((d) => d !== day),
                  )
                }
              />
            </div>

            <Toggle
              label={t("deliverAnywhere")}
              description={t("deliverAnywhereNote")}
              checked={form.deliverAnywhere}
              onChange={(v) => update("deliverAnywhere", v)}
            />
            {form.deliverAnywhere && (
              <Field label={t("deliveryFee")} error={errors.deliveryFee}>
                <MoneyInput
                  value={form.deliveryFee}
                  onChange={(v) => update("deliveryFee", v)}
                  error={errors.deliveryFee}
                />
              </Field>
            )}
          </div>
        )}

        {/* ── Step 5: Fuel & pickup ──────────────────────────────────── */}
        {step === 5 && (
          <div className="space-y-4">
            <StepHeader
              title={t("fuelPolicyPickup")}
              subtitle={t("fuelDisputesNote")}
            />

            <Field label={t("fuelPolicy")}>
              <select
                className={inputCls()}
                value={form.fuelPolicyType}
                onChange={(e) => update("fuelPolicyType", e.target.value)}
              >
                <option value="FULL_TO_FULL">{t("fuelFullToFull")}</option>
                <option value="SAME_LEVEL">{t("fuelSameLevel")}</option>
                <option value="FREE_TANK">{t("fuelFreeTank")}</option>
                <option value="OWNER_HANDLES">{t("fuelOwnerHandles")}</option>
              </select>
            </Field>

            {form.fuelPolicyType === "FULL_TO_FULL" && (
              <Field
                label={t("refuelFee")}
                error={errors.refuelingFee}
              >
                <MoneyInput
                  value={form.refuelingFee}
                  onChange={(v) => update("refuelingFee", v)}
                  error={errors.refuelingFee}
                />
              </Field>
            )}

            <div className="border-t border-sand pt-4">
              <Field label={t("ownPickupPoint")}>
                <input
                  className={inputCls()}
                  value={form.locationName}
                  onChange={(e) => update("locationName", e.target.value)}
                  placeholder={t("pickupPlaceholder")}
                />
              </Field>
              {form.locationName.trim() && (
                <div className="mt-3">
                  <Field label={t("neighbourhood")}>
                    <select
                      className={inputCls()}
                      value={form.locationNeighborhoodId}
                      onChange={(e) =>
                        update("locationNeighborhoodId", e.target.value)
                      }
                    >
                      <option value="">Select…</option>
                      {neighborhoods.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
              <p className="mt-2 text-xs text-ink-faint">
                Custom pickup points are reviewed before they appear to clients.
                Platform locations (airport, convention centre) are always available.
              </p>
            </div>

            <div className="rounded-xl bg-warning-bg p-3">
              <p className="text-xs text-warning">
                Your listing goes to our team for review. Most are approved within
                a day, and we&apos;ll text you when it&apos;s live.
              </p>
            </div>

            {submitError && (
              <div className="flex items-start gap-2 rounded-xl bg-danger-bg p-3">
                <AlertCircle className="mt-px h-4 w-4 shrink-0 text-danger" />
                <p className="text-xs text-danger">{submitError}</p>
              </div>
            )}
          </div>
        )}

        {/* ── Navigation ─────────────────────────────────────────────── */}
        <div className="mt-6 flex items-center justify-between gap-3 border-t border-sand-dark pt-5">
          <button
            type="button"
            onClick={back}
            disabled={step === 1 || submitting}
            className="btn btn-secondary disabled:invisible"
          >
            <ChevronLeft className="h-4 w-4" />
            {t("back")}
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={next}
              className="btn btn-primary"
            >
              {t("continue")}
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="btn btn-primary disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? t("submitting") : t("submitForReview")}
            </button>
          )}
        </div>
      </div>

      <aside className="rounded-[1.25rem] bg-brand-wash p-5">
        <h3 className="mb-2 text-base font-bold text-ink">{t(TIPS[step - 1][0])}</h3>
        <p className="text-sm leading-[1.6] text-ink-soft">{t(TIPS[step - 1][1])}</p>
      </aside>
      </div>
    </div>
  );
}

// ── Small presentational helpers ───────────────────────────────────────────

function inputCls(error?: string) {
  return `input w-full ${error ? "!border-danger-soft bg-danger-tint" : ""}`;
}

function title(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

function StepHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      {/* The control sits inside the label, which names it for screen
          readers. A sibling label with no htmlFor named nothing, so these
          fields were read out without a name. */}
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-ink">
          {label}
        </span>
        {children}
      </label>
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}

function ErrorText({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-xs text-danger-strong">{children}</p>;
}

function MoneyInput({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-soft">
        {currencyCode}
      </span>
      <input
        className={`${inputCls(error)} !pl-14`}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))}
        inputMode="numeric"
        placeholder="0"
      />
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left hover:border-brand ${checked ? "border-brand bg-brand-wash" : "border-sand-dark"}`}
    >
      <span
        className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          checked ? "bg-brand" : "bg-sand-dark"
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full bg-white transition-transform ${
            checked ? "translate-x-4" : ""
          }`}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="block text-xs text-ink-soft">{description}</span>
      </span>
    </button>
  );
}

/**
 * Drafts saved before prices were entered per day held weekly and monthly
 * totals under the old keys. Convert them so an owner part-way through
 * doesn't lose what they typed.
 */
function upgradeDraft(raw: unknown): Partial<FormState> {
  const d = (raw ?? {}) as Record<string, unknown>;
  if (d.prices) return d as Partial<FormState>;
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  const per = (k: string, n: number) => (Number(s(k)) > 0 ? String(Math.round(Number(s(k)) / n)) : "");
  const { perDayInCity, perDayOutsideCity, perWeekInCity, perWeekOutsideCity, perMonth, ...rest } = d;
  void perDayInCity; void perDayOutsideCity; void perWeekInCity; void perWeekOutsideCity; void perMonth;
  return {
    ...(rest as Partial<FormState>),
    prices: {
      dayInCity: s("perDayInCity"),
      dayOutsideCity: s("perDayOutsideCity"),
      weekInCity: per("perWeekInCity", 7),
      weekOutsideCity: per("perWeekOutsideCity", 7),
      month: per("perMonth", 30),
    },
  };
}
