'use client'

/**
 * components/booking/BookingWizard.tsx
 *
 * Multi-step booking wizard — client component.
 * Steps:
 *   1. Configure rental (type, scope, dates, driver, location)
 *   2. Live price breakdown
 *   3. Client information
 *   4. Payment method selection
 *   5. Payment processing (MoMo or Bank Transfer)
 *   (Confirmation is its own page at /book/[carId]/confirmation)
 *
 * Design: Premium, refined — forest green + gold, clean card layout,
 * smooth step transitions, real-time price updates.
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { signIn } from 'next-auth/react'
import { getAuthErrorMessage } from '@/lib/auth'
import { Link } from "@/i18n/navigation";
import { paymentsEnabledClient } from '@/lib/deposit-copy'
import Image from "next/image";
import cloudinaryLoader from "@/lib/cloudinary-loader";
import { useRouter } from "@/i18n/navigation";
import { motion, AnimatePresence } from 'framer-motion'
import { CalendarDays, MapPin, User, CreditCard, ChevronRight, ChevronLeft, Info, Check, Car, Fuel, Clock } from 'lucide-react'
import { formatMoney } from '@/lib/currency'
import { ROUTES } from '@/lib/routes'
import { calculateBookingPrice, calcDurationDays, rentalTypeForDays } from '@/lib/booking/pricing'
import { noticeMet } from '@/lib/booking/notice'
import { EVERY_DAY, WEEK_ORDER, isOpenWeekday, firstClosedDay, weekdayOfKey, tripDayKeys, dayKey, dayNoon } from '@/lib/booking/weekdays'
import { useDayNames } from '@/lib/booking/use-day-names'
import Logo from '@/components/brand/Logo'
import { StepIndicator } from './StepIndicator'
import { RateTiers } from './RateTiers'
import { DateRangePicker } from './DateRangePicker'
import { LocationPicker } from './LocationPicker'
import { DriverToggle } from './DriverToggle'
import { PriceBreakdown } from './PriceBreakdown'
import { ClientInfoForm } from './ClientInfoForm'
import { PaymentStep } from './PaymentStep'
import { PhoneCodeStep } from '@/components/auth/PhoneCodeStep'
import { promoReasonKey, type AppliedPromo } from './PromoCodeField'
import { FuelPolicyBadge } from '@/components/FuelPolicyBadge'
import AgreementModal from '@/components/agreement/AgreementModal'
import { previewFacts, type AgreementListing } from '@/lib/agreement-template'

// ─── Types ────────────────────────────────────────────────────────────────────

interface CarData {
  id: string
  make: string
  model: string
  year: number
  coverPhotoUrl: string | null
  minBookingDays: number | null
  pricing: {
    perDayInCity: number
    perDayOutsideCity: number
    perWeekInCity: number
    perWeekOutsideCity: number
    perMonth: number
    driverEnabled: boolean
    driverSurchargePerDay: number
    depositEnabled: boolean
    depositAmount: number
  } | null
  fuelPolicy: {
    type: string
    refuelFee: number | null
    description: string | null
  } | null
  ownerName: string
  ownerSince: string
  deliverAnywhere: boolean
  deliveryFee: number
  /** The owner's plan rate, which sets the booking fee. */
  commissionRatePercent: number
  /** Hours the owner has to answer a request (admin setting). */
  confirmHours: number
  /** Set when the owner asks renters to accept a rental agreement (lib/agreement.ts). */
  agreement?: AgreementListing | null
}

interface LocationsData {
  platformLocations: Array<{ id: string; name: string; description: string | null; icon: string | null }>
  ownerLocations: Array<{ id: string; name: string; description: string | null; neighborhood: string | null; deliveryFee: number }>
}

interface ClientProfile {
  name: string | null
  phone: string | null
  email: string | null
}

interface BookingWizardProps {
  car: CarData
  locations: LocationsData
  clientProfile: ClientProfile | null
  isLoggedIn: boolean
  /** ZuriDrive credit the signed-in renter can put toward the fee. */
  availableCredit?: number
  prefill?: {
    startDate?: string
    endDate?: string
    rentalType?: 'PER_DAY' | 'PER_WEEK' | 'PER_MONTH'
    tripScope?: 'IN_CITY' | 'OUTSIDE_CITY'
  }
}

// Exported so the step components share this exact contract rather than
// declaring their own looser copy.
export interface BookingFormState {
  // Step 1 — Configure
  tripScope: 'IN_CITY' | 'OUTSIDE_CITY' | null
  startDate: Date | null
  endDate: Date | null
  withDriver: boolean
  locationId: string | null         // platform_ or owner_ prefixed ID
  customLocationText: string
  customLocationLat: number | null
  customLocationLng: number | null
  deliveryFee: number

  // Step 2 — Client info
  clientName: string
  clientPhone: string
  clientEmail: string
  /** Renter confirms they hold a licence and will show it at handover. */
  licenceAttested: boolean
  termsAccepted: boolean
  /** The owner's rental agreement, when they use one. */
  agreementAccepted: boolean
  /** Anything the renter wants the owner to know before handover. */
  renterNote: string

  // Step 3 — Payment
  paymentMethod: 'MTN_MOMO' | 'BANK_TRANSFER'
  momoPhone: string
}

/** Type-safe field updater passed down to each step. */
export type BookingFormUpdater = <K extends keyof BookingFormState>(
  key: K,
  value: BookingFormState[K],
) => void

// Whether the platform actually collects money. Drives wording only.
const PAYMENTS_LIVE = paymentsEnabledClient()

const STEPS = [
  { id: 1, labelKey: 'configure', icon: CalendarDays },
  { id: 2, labelKey: 'yourDetails', icon: User },
  // Wording depends on whether money is actually collected; both keys exist.
  { id: 3, labelKey: PAYMENTS_LIVE ? 'payment' : 'confirm', icon: CreditCard },
]

// ─── Main Component ───────────────────────────────────────────────────────────

/** A date from the URL as noon Kigali on that day, or null if it isn't a date. */
function prefillDay(value: string | undefined): Date | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : dayNoon(dayKey(d))
}

export function BookingWizard({
  car,
  locations,
  clientProfile,
  isLoggedIn,
  availableCredit,
  prefill,
}: BookingWizardProps) {
  const t = useTranslations('booking')
  const tAgreement = useTranslations('agreement.ui')
  const tErr = useTranslations('bookingErrors')
  /** The server's error in the reader's language when it sends a known code. */
  function serverError(data: { code?: string; params?: Record<string, number>; error?: string }) {
    if (data.code && tErr.has(data.code)) return tErr(data.code, data.params ?? {})
    return data.error ?? tErr('SERVER_ERROR')
  }
  const dayNames = useDayNames()
  const router = useRouter()
  const [currentStep, setCurrentStep] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [bookingId, setBookingId] = useState<string | null>(null)
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  // Kigali day keys the car is booked or blocked on (not which).
  const [unavailable, setUnavailable] = useState<Set<string>>(() => new Set())
  const [availabilityLoading, setAvailabilityLoading] = useState(true)
  // Days of the week the owner rents the car (bitmask, bit 0 = Sunday).
  const [openWeekdays, setOpenWeekdays] = useState(EVERY_DAY)
  // Hours of notice the owner needs before a pickup.
  const [noticeHours, setNoticeHours] = useState(0)
  // A promo code the server accepted for the booking fee shown on step 3.
  const [promo, setPromo] = useState<AppliedPromo | null>(null)
  const [showAgreement, setShowAgreement] = useState(false)
  // Booking needs an account. A guest creates one here from the details they
  // already typed, choosing only a password; once SMS is on, the number is
  // then confirmed with a code. Either way the request is sent right after.
  const [accountStep, setAccountStep] = useState<'create' | 'confirm' | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [newPasswordAgain, setNewPasswordAgain] = useState('')
  // The number already has an account: the renter signs in, then books.
  const [signInNeeded, setSignInNeeded] = useState(false)
  // The account panel and code step open below the send button, out of view
  // on most screens, so the page is brought to them.
  const accountPanelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (accountStep) accountPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [accountStep])

  // Form state
  const [form, setForm] = useState<BookingFormState>({
    tripScope: prefill?.tripScope ?? 'IN_CITY',
    // Dates carried over from search, moved to noon Kigali like the calendar's.
    startDate: prefillDay(prefill?.startDate),
    endDate: prefillDay(prefill?.endDate),
    withDriver: false,
    locationId: null,
    customLocationText: '',
    customLocationLat: null,
    customLocationLng: null,
    deliveryFee: 0,
    // Pre-fill client info if logged in
    clientName: clientProfile?.name ?? '',
    clientPhone: clientProfile?.phone ?? '',
    clientEmail: clientProfile?.email ?? '',
    licenceAttested: false,
    termsAccepted: false,
    agreementAccepted: false,
    renterNote: '',
    paymentMethod: 'MTN_MOMO',
    momoPhone: clientProfile?.phone ?? '',
  })

  // Load the days the car can't be rented, for the calendar
  useEffect(() => {
    fetch(`/api/cars/${car.id}/availability`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.unavailable)) setUnavailable(new Set<string>(data.unavailable))
        if (typeof data.availableWeekdays === 'number') setOpenWeekdays(data.availableWeekdays)
        if (typeof data.minNoticeHours === 'number') setNoticeHours(data.minNoticeHours)
      })
      .catch(console.error)
      .finally(() => setAvailabilityLoading(false))
  }, [car.id])

  // ─── Live price calculation ─────────────────────────────────────────────────
  const pricing = (() => {
    if (!form.startDate || !form.endDate || !car.pricing) return null
    try {
      return calculateBookingPrice({
        commissionRatePercent: car.commissionRatePercent,
        tripScope: form.tripScope,
        startDate: form.startDate,
        endDate: form.endDate,
        withDriver: form.withDriver,
        deliveryFee: form.deliveryFee,
        pricingMatrix: car.pricing,
      })
    } catch {
      return null
    }
  })()

  // The rate follows the number of days; the renter never picks it.
  const days =
    form.startDate && form.endDate && form.endDate > form.startDate
      ? calcDurationDays(form.startDate, form.endDate)
      : null
  const rentalType = days ? rentalTypeForDays(days) : 'PER_DAY'

  // Dates the car can't be out on: a weekday the owner doesn't rent, or a day
  // that is booked or blocked. Checked here so the renter hears it straight
  // away; the booking endpoint checks the same thing again.
  const openDayNames = WEEK_ORDER.filter((d) => isOpenWeekday(openWeekdays, d)).map((d) => dayNames.weekday(d))
  const dateConflict = (() => {
    if (!form.startDate || !form.endDate || form.endDate <= form.startDate) return null
    if (!noticeMet(form.startDate, noticeHours)) return t('datesNoticeTooShort', { count: noticeHours })
    const closed = firstClosedDay(openWeekdays, form.startDate, form.endDate)
    if (closed) return t('datesClosedDay', { day: dayNames.weekday(weekdayOfKey(closed)), days: openDayNames.join(', ') })
    if (tripDayKeys(form.startDate, form.endDate).some((k) => unavailable.has(k))) return t('datesUnavailable')
    return null
  })()

  // What is charged now: the booking fee less credit. Nothing while online
  // payments are off.
  const credit = availableCredit ?? 0
  // A code was checked against one fee; if the trip changes, check it again.
  const activePromo = promo && pricing && promo.fee === pricing.commissionAmount ? promo : null
  const feeDueNow =
    PAYMENTS_LIVE && pricing
      ? Math.max(0, pricing.commissionAmount - (activePromo?.discount ?? 0) - credit)
      : 0

  // The owner's rental agreement, filled in with the trip so far.
  const pickupName = (() => {
    const id = form.locationId
    if (id) {
      const own = locations.ownerLocations.find((l) => l.id === id)
      if (own) return own.neighborhood ? `${own.name}, ${own.neighborhood}` : own.name
      const platform = locations.platformLocations.find((l) => l.id === id)
      if (platform) return platform.name
    }
    return form.customLocationText
  })()
  const agreementFacts =
    car.agreement && pricing && form.startDate && form.endDate
      ? previewFacts(car.agreement, {
          renterName: form.clientName.trim(),
          start: form.startDate,
          end: form.endDate,
          place: pickupName,
          withDriver: form.withDriver,
          scope: pricing.baseRateDetail.scope,
          feeOnline: PAYMENTS_LIVE,
          pricing,
        })
      : null

  // ─── Field updater ──────────────────────────────────────────────────────────
  const update = useCallback(<K extends keyof BookingFormState>(
    key: K,
    value: BookingFormState[K],
  ) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => { const next = { ...e }; delete next[key]; return next })
  }, [])

  // ─── Validation ─────────────────────────────────────────────────────────────
  function validateStep(step: number): boolean {
    const errs: Record<string, string> = {}

    if (step === 1) {
      if (!form.startDate) errs.startDate = t('errPickupDate')
      if (!form.endDate) errs.endDate = t('errReturnDate')
      if (form.startDate && form.endDate && form.endDate <= form.startDate) {
        errs.endDate = t('errReturnBeforePickup')
      }
      if (car.minBookingDays && form.startDate && form.endDate) {
        const days = Math.ceil((form.endDate.getTime() - form.startDate.getTime()) / 86400000)
        if (days < car.minBookingDays) {
          errs.endDate = t('errMinDays', { count: car.minBookingDays })
        }
      }
      if (dateConflict) errs.endDate = dateConflict
      if (!form.locationId && !form.customLocationText) {
        errs.location = t('errLocation')
      }
    }

    if (step === 2) {
      if (!form.clientName.trim()) errs.clientName = t('errNameRequired')
      if (!form.clientPhone.trim()) errs.clientPhone = t('errPhoneRequired')
      if (!/^(\+?250|0)[7][0-9]{8}$/.test(form.clientPhone.replace(/\s/g, ''))) {
        errs.clientPhone = t('errPhoneInvalid')
      }
      if (!form.licenceAttested)
        errs.licenceAttested = t('errLicence')
      if (!form.termsAccepted)
        errs.termsAccepted = t('errTerms')
      if (car.agreement && !form.agreementAccepted)
        errs.agreementAccepted = tAgreement('acceptError')
    }

    if (step === 3) {
      if (PAYMENTS_LIVE && feeDueNow > 0 && form.paymentMethod === 'MTN_MOMO' && !form.momoPhone.trim()) {
        errs.momoPhone = t('errMomoPhone')
      }
    }

    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  // ─── Navigation ─────────────────────────────────────────────────────────────
  function nextStep() {
    if (!validateStep(currentStep)) return
    setCurrentStep((s) => Math.min(s + 1, STEPS.length))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function prevStep() {
    setCurrentStep((s) => Math.max(s - 1, 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // ─── Step 3: Create booking then handle payment ──────────────────────────────
  async function createBookingAndPay() {
    if (!validateStep(3)) return
    if (!form.startDate || !form.endDate || !pricing) return

    setIsSubmitting(true)
    setErrors({})

    try {
      // 1. Create booking
      const bookingRes = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          carId: car.id,
          tripScope: rentalType === 'PER_MONTH' ? null : form.tripScope,
          startDate: form.startDate.toISOString(),
          endDate: form.endDate.toISOString(),
          withDriver: form.withDriver,
          pickupLocationId: form.locationId ?? undefined,
          customLocationText: form.customLocationText || undefined,
          customLocationLat: form.customLocationLat ?? undefined,
          customLocationLng: form.customLocationLng ?? undefined,
          deliveryFee: form.deliveryFee,
          clientName: form.clientName,
          clientPhone: form.clientPhone,
          clientEmail: form.clientEmail || undefined,
          licenceAttested: form.licenceAttested,
          acceptTerms: form.termsAccepted,
          acceptAgreement: car.agreement ? form.agreementAccepted : undefined,
          renterNote: form.renterNote.trim() || undefined,
          paymentMethod: form.paymentMethod,
          promoCode: PAYMENTS_LIVE && activePromo ? activePromo.code : undefined,
        }),
      })

      const bookingData = await bookingRes.json()

      if (!bookingRes.ok) {
        // The code stopped working since it was checked: take it off so the
        // renter sees the real fee before trying again.
        if (bookingData.promoReason) {
          setPromo(null)
          setErrors({ submit: t(promoReasonKey(bookingData.promoReason)) })
          return
        }
        if (bookingData.signInRequired) {
          setSignInNeeded(true)
          setErrors({ submit: t('phoneHasAccount') })
          return
        }
        if (bookingData.accountRequired) {
          setAccountStep('create')
          return
        }
        if (bookingData.phoneVerificationRequired) {
          setAccountStep('confirm')
          return
        }
        setErrors({ submit: serverError(bookingData) })
        return
      }

      setBookingId(bookingData.bookingId)
      setPaymentId(bookingData.paymentId)

      // With payments switched off the booking is already with the owner
      // (AWAITING_OWNER_CONFIRMATION) and there is nothing to charge. Asking
      // the server to start a MoMo payment here failed with "already
      // processed" and left the renter on step 3 with a booking they could
      // not see. Go straight to the confirmation, which explains direct
      // settlement.
      // Credit can also cover the whole fee, which leaves nothing to charge.
      if (!PAYMENTS_LIVE || bookingData.status === 'AWAITING_OWNER_CONFIRMATION') {
        router.push(`/book/${car.id}/confirmation?bookingId=${bookingData.bookingId}`)
        return
      }

      // 2. Initiate MoMo payment if that method selected
      if (form.paymentMethod === 'MTN_MOMO') {
        const momoRes = await fetch(`/api/bookings/${bookingData.bookingId}/payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'initiate_momo',
            phoneNumber: form.momoPhone,
          }),
        })
        const momoData = await momoRes.json()
        if (!momoRes.ok) {
          setErrors({ submit: momoData.error ?? tErr('PAYMENT_PROMPT_FAILED') })
          return
        }
      }

      // Navigate to payment confirmation page
      router.push(`/book/${car.id}/payment?bookingId=${bookingData.bookingId}&method=${form.paymentMethod}`)
    } catch {
      setErrors({ submit: tErr('SERVER_ERROR') })
    } finally {
      setIsSubmitting(false)
    }
  }

  // ─── Guest: create the account, then send the request ──────────────────────
  async function createAccountAndBook() {
    if (newPassword.length < 8) {
      setErrors({ submit: t('accountPasswordTooShort') })
      return
    }
    if (newPassword !== newPasswordAgain) {
      setErrors({ submit: t('accountPasswordsDontMatch') })
      return
    }
    setIsSubmitting(true)
    setErrors({})
    let verifyPhone = false
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.clientName.trim(),
          phone: form.clientPhone.trim(),
          email: form.clientEmail.trim() || undefined,
          password: newPassword,
          acceptTerms: form.termsAccepted,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrors({ submit: data.error ?? t('accountCreateFailed') })
        return
      }
      const result = await signIn('phone-password', {
        phone: data.user?.phone ?? form.clientPhone,
        password: newPassword,
        redirect: false,
      })
      if (result?.error) {
        setErrors({ submit: getAuthErrorMessage(result.error) })
        return
      }
      verifyPhone = !!data.verifyPhone
    } catch {
      setErrors({ submit: tErr('SERVER_ERROR') })
      return
    } finally {
      setIsSubmitting(false)
    }
    setNewPassword('')
    setNewPasswordAgain('')
    if (verifyPhone) {
      setAccountStep('confirm')
      return
    }
    setAccountStep(null)
    await createBookingAndPay()
  }

  /** Back to this car with the dates kept, after signing in. */
  const signInHref = (() => {
    const q = new URLSearchParams()
    if (form.startDate) q.set('startDate', dayKey(form.startDate))
    if (form.endDate) q.set('endDate', dayKey(form.endDate))
    if (rentalType !== 'PER_MONTH' && form.tripScope) q.set('tripScope', form.tripScope)
    const back = `/book/${car.id}${q.toString() ? `?${q}` : ''}`
    return `/login?callbackUrl=${encodeURIComponent(back)}`
  })()

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-bone">
      {/* ── Top car summary bar ── */}
      <div className="bg-white border-b border-sand-dark sticky top-0 z-40">
        {/* This page deliberately has no site navbar - a checkout flow with a
            full nav invites people to wander out of it. But it also left no way
            back at all except the browser button, so the brand and a return
            link live in the sticky bar instead. One sticky header, not two. */}
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link href={ROUTES.home} className="no-underline" aria-label="ZuriDrive">
            <Logo size="sm" />
          </Link>
          <div className="hidden md:block">
            <StepIndicator steps={STEPS.map((st) => ({ ...st, label: t(st.labelKey) }))} currentStep={currentStep} />
          </div>
          <Link
            href={ROUTES.carDetail(car.id)}
            className="flex items-center gap-1 text-sm font-semibold text-ink-soft no-underline hover:text-brand"
          >
            <ChevronLeft className="h-4 w-4" />
            {t("backToCar")}
          </Link>
        </div>
        <div className="max-w-5xl mx-auto px-4 pb-3 md:hidden">
          <StepIndicator steps={STEPS.map((st) => ({ ...st, label: t(st.labelKey) }))} currentStep={currentStep} />
        </div>
        <div className="max-w-5xl mx-auto px-4 pb-3 flex items-center gap-4 lg:hidden">
          {car.coverPhotoUrl && (
            <Image
              loader={cloudinaryLoader}
              src={car.coverPhotoUrl}
              alt={`${car.make} ${car.model}`}
              width={56}
              height={40}
              className="w-14 h-10 object-cover rounded-lg"
            />
          )}
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-ink truncate">
              {car.year} {car.make} {car.model}
            </p>
            <p className="text-xs text-ink-soft">{car.ownerName}</p>
          </div>
          {pricing && (
            <div className="text-right">
              <p className="font-bold text-brand">{formatMoney(pricing.subtotalBeforeDeposit)}</p>
              <p className="text-xs text-ink-soft">{t("tripPrice")}</p>
            </div>
          )}
        </div>

      </div>

      {/* ── Main content ── */}
      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-8">

          {/* Left: step content */}
          <div>
            <AnimatePresence mode="wait">
              {currentStep === 1 && (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-5"
                >
                  {/* Date range */}
                  <div className="bg-white rounded-[1.25rem] p-6 border border-sand-dark">
                    <h2 className="text-lg font-semibold text-ink mb-4">{t("selectDates")}</h2>
                    <DateRangePicker
                      startDate={form.startDate}
                      endDate={form.endDate}
                      onChange={(start, end) => {
                        update('startDate', start)
                        update('endDate', end)
                      }}
                      unavailable={unavailable}
                      openWeekdays={openWeekdays}
                      noticeHours={noticeHours}
                      minBookingDays={car.minBookingDays ?? 1}
                      loading={availabilityLoading}
                    />
                    {noticeHours > 0 && !dateConflict && (
                      <p className="mt-3 text-sm text-ink-soft">{t('noticeNeeded', { count: noticeHours })}</p>
                    )}
                    {openDayNames.length < 7 && (
                      <p className="mt-3 text-sm text-ink-soft">{t('openDaysOnly', { days: openDayNames.join(', ') })}</p>
                    )}
                    {dateConflict && !errors.endDate && (
                      <p className="mt-2 text-sm font-medium text-danger">{dateConflict}</p>
                    )}
                    {errors.startDate && <p className="text-red-500 text-sm mt-2">{errors.startDate}</p>}
                    {errors.endDate && <p className="text-red-500 text-sm mt-2">{errors.endDate}</p>}
                  </div>

                  {/* Where the trip goes, and the rate the dates fall into */}
                  <div className="bg-white rounded-[1.25rem] p-6 border border-sand-dark space-y-5">
                    {rentalType !== 'PER_MONTH' ? (
                      <div>
                        <p className="text-sm font-semibold text-ink mb-3">{t("tripScope")}</p>
                        <div className="grid grid-cols-2 gap-3">
                          {(['IN_CITY', 'OUTSIDE_CITY'] as const).map((scope) => (
                            <button
                              key={scope}
                              type="button"
                              onClick={() => update('tripScope', scope)}
                              className={`
                                px-4 py-3 rounded-xl border-2 text-sm font-medium transition-all
                                ${form.tripScope === scope
                                  ? 'border-brand bg-brand-wash text-brand'
                                  : 'border-sand-dark text-ink hover:border-sand-darker'
                                }
                              `}
                            >
                              {scope === 'IN_CITY' ? t('inCity') : t('outsideCity')}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-brand bg-brand-wash rounded-lg px-4 py-2 border border-brand/20">
                        {t("monthlyAnywhere")}
                      </p>
                    )}
                    <RateTiers pricing={car.pricing} days={days} tripScope={form.tripScope} />
                  </div>

                  {/* Driver option */}
                  {car.pricing?.driverEnabled && (
                    <div className="bg-white rounded-[1.25rem] p-6 border border-sand-dark">
                      <DriverToggle
                        enabled={form.withDriver}
                        onChange={(v) => update('withDriver', v)}
                        surchargePerDay={car.pricing.driverSurchargePerDay}
                        durationDays={
                          form.startDate && form.endDate
                            ? Math.max(1, Math.ceil((form.endDate.getTime() - form.startDate.getTime()) / 86400000))
                            : null
                        }
                      />
                    </div>
                  )}

                  {/* Pickup location */}
                  <div className="bg-white rounded-[1.25rem] p-6 border border-sand-dark">
                    <h2 className="text-lg font-semibold text-ink mb-2">{t("pickupLocation")}</h2>
                    <p className="text-sm text-ink-soft mb-4">{t("whereCollect")}</p>
                    <LocationPicker
                      platformLocations={locations.platformLocations}
                      ownerLocations={locations.ownerLocations}
                      selectedId={form.locationId}
                      customText={form.customLocationText}
                      onSelectId={(id, deliveryFee) => {
                        update('locationId', id)
                        update('customLocationText', '')
                        update('deliveryFee', deliveryFee ?? 0)
                      }}
                      onCustomText={(text) => {
                        update('customLocationText', text)
                        update('locationId', null)
                        update('deliveryFee', 0)
                      }}
                    />
                    {errors.location && <p className="text-red-500 text-sm mt-2">{errors.location}</p>}
                  </div>

                  {/* Fuel policy reminder */}
                  {car.fuelPolicy && (
                    <div className="bg-white rounded-[1.25rem] p-5 border border-sand-dark">
                      <div className="flex items-center gap-2 mb-2">
                        <Fuel size={16} className="text-accent" />
                        <p className="text-sm font-medium text-ink-muted">{t("fuelPolicy")}</p>
                      </div>
                      <FuelPolicyBadge
                        type={car.fuelPolicy.type as 'FULL_TO_FULL' | 'SAME_LEVEL' | 'FREE_TANK' | 'OWNER_HANDLES'}
                        refuelFee={car.fuelPolicy.refuelFee ?? undefined}
                        description={car.fuelPolicy.description ?? undefined}
                      />
                    </div>
                  )}
                </motion.div>
              )}

              {currentStep === 2 && (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.25 }}
                >
                  <div className="bg-white rounded-[1.25rem] p-6 border border-sand-dark">
                    <h2 className="text-lg font-semibold text-ink mb-1">{t("yourDetails")}</h2>
                    <p className="text-sm text-ink-soft mb-6">
                      {isLoggedIn
                        ? t('detailsPrefilled')
                        : t('detailsRequired')}
                    </p>
                    <ClientInfoForm
                      form={form}
                      errors={errors}
                      isLoggedIn={isLoggedIn}
                      onChange={update}
                      onOpenAgreement={car.agreement ? () => setShowAgreement(true) : undefined}
                    />
                  </div>
                </motion.div>
              )}

              {currentStep === 3 && (
                <motion.div
                  key="step3"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.25 }}
                >
                  <PaymentStep
                    form={form}
                    pricing={pricing}
                    errors={errors}
                    onChange={update}
                    isLoggedIn={isLoggedIn}
                    credit={credit}
                    carId={car.id}
                    promo={activePromo}
                    onPromoChange={setPromo}
                    confirmHours={car.confirmHours}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Navigation buttons. Long labels (Kinyarwanda) wrap inside the
                button on a phone instead of running off its edge. */}
            <div className="flex items-center justify-between gap-3 mt-6">
              {currentStep > 1 ? (
                <button
                  onClick={prevStep}
                  className="btn btn-secondary shrink-0"
                >
                  <ChevronLeft size={18} />
                  {t("back")}
                </button>
              ) : (
                /* Step 1 had an empty div here, so the only way out of the
                   wizard was the browser's back button — a dead end for anyone
                   who opened it to check a price and changed their mind. */
                <Link
                  href={`/cars/${car.id}`}
                  className="btn btn-secondary"
                >
                  <ChevronLeft size={18} />
                  {t("backToCar")}
                </Link>
              )}

              {currentStep < STEPS.length ? (
                <button
                  onClick={nextStep}
                  className="btn btn-primary"
                >
                  {t("continue")}
                  <ChevronRight size={18} />
                </button>
              ) : (
                <button
                  onClick={createBookingAndPay}
                  disabled={isSubmitting}
                  className="btn btn-primary btn-lg min-w-0 whitespace-normal text-center leading-snug"
                >
                  {isSubmitting ? t('processing') : PAYMENTS_LIVE && feeDueNow > 0 ? t('payFeeAndSend') : t('sendRequest')}
                  {!isSubmitting && <ChevronRight size={18} />}
                </button>
              )}
            </div>

            <div ref={accountPanelRef}>
            {accountStep === 'create' && (
              <div className="mt-4 rounded-xl border border-sand-dark bg-white px-4 py-4">
                <p className="text-sm font-semibold text-ink">{t('accountTitle')}</p>
                <p className="mt-1 text-sm text-ink-soft">
                  {t('accountBody', { name: form.clientName.trim(), phone: form.clientPhone.trim() })}
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="booking-new-password" className="block text-sm font-medium text-ink">
                      {t('accountPassword')}
                    </label>
                    <input
                      id="booking-new-password"
                      type="password"
                      autoComplete="new-password"
                      className="input mt-1 w-full"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="booking-new-password-again" className="block text-sm font-medium text-ink">
                      {t('accountPasswordAgain')}
                    </label>
                    <input
                      id="booking-new-password-again"
                      type="password"
                      autoComplete="new-password"
                      className="input mt-1 w-full"
                      value={newPasswordAgain}
                      onChange={(e) => setNewPasswordAgain(e.target.value)}
                    />
                  </div>
                </div>
                <p className="mt-1 text-xs text-ink-faint">{t('accountPasswordHint')}</p>
                <button
                  type="button"
                  className="btn btn-primary mt-3"
                  disabled={isSubmitting}
                  onClick={createAccountAndBook}
                >
                  {isSubmitting ? t('processing') : t('accountCreateAndSend')}
                </button>
              </div>
            )}

            {accountStep === 'confirm' && (
              <div className="mt-4">
                <p className="mb-2 text-sm text-ink-soft">{t('confirmPhoneBeforeSending')}</p>
                <PhoneCodeStep
                  onDone={() => {
                    setAccountStep(null)
                    void createBookingAndPay()
                  }}
                />
              </div>
            )}
            </div>

            {errors.submit && (
              <div className="mt-4 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                <p className="text-sm text-red-700">{errors.submit}</p>
                {signInNeeded && (
                  <Link
                    href={signInHref}
                    className="mt-2 inline-block text-sm font-medium text-red-800 underline"
                  >
                    {t('signInToBook')}
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Right: sticky price summary */}
          <div className="hidden lg:block">
            <div className="sticky top-24">
              <PriceBreakdown
                pricing={pricing}
                car={{ ...car, coverPhotoUrl: car.coverPhotoUrl, ownerName: car.ownerName }}
                form={{
                  rentalType,
                  tripScope: rentalType === 'PER_MONTH' ? null : form.tripScope,
                  startDate: form.startDate,
                  endDate: form.endDate,
                  withDriver: form.withDriver,
                }}
              />
            </div>
          </div>

        </div>
      </div>
      {showAgreement && agreementFacts && car.agreement && (
        <AgreementModal facts={agreementFacts} terms={car.agreement.terms} onClose={() => setShowAgreement(false)} />
      )}
    </div>
  )
}
