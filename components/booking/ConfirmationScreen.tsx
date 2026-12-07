'use client'

/**
 * components/booking/ConfirmationScreen.tsx
 *
 * Shown after a request is sent: who it went to, what happens next, and the
 * money split (booking fee online, the rest and any deposit to the owner at
 * pickup).
 */

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import Image from "next/image";
import cloudinaryLoader from "@/lib/cloudinary-loader";
import { motion } from 'framer-motion'
import { Copy, Check, MessageSquare, Smartphone, Camera, KeyRound, Landmark } from 'lucide-react'
import { Link } from "@/i18n/navigation";
import { formatMoney } from '@/lib/currency'

interface ConfirmationScreenProps {
  booking: {
    id: string
    reference: string
    status: string
    startDate: string
    endDate: string
    rentalType: string
    withDriver: boolean
    baseAmount: number
    driverSurchargeTotal: number
    deliveryFee: number
    subtotal: number
    depositAmount: number
    bookingFee: number
    feeCreditApplied: number
    promoDiscount: number
    feeCollected: boolean
    rentalDueAtPickup: number
    paymentMethod: string
    car: {
      make: string
      model: string
      year: number
      coverPhotoUrl: string | null
      ownerName: string
      ownerPhone: string
    }
    client: {
      name: string
      phone: string
      isGuest: boolean
    }
    pickupLocation: string
  }
}

export function ConfirmationScreen({ booking }: ConfirmationScreenProps) {
  const t = useTranslations('confirmation')
  const locale = useLocale()
  const [copied, setCopied] = useState(false)
  const isBankTransfer = booking.paymentMethod === 'BANK_TRANSFER'
  const owner = booking.car.ownerName

  const startDate = new Date(booking.startDate)
  const endDate = new Date(booking.endDate)

  function copyRef() {
    navigator.clipboard.writeText(booking.reference)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const fmt = (d: Date) =>
    d.toLocaleDateString(locale === 'rw' ? 'rw-RW' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

  const steps: { icon: React.ElementType; title: string; body: string }[] = isBankTransfer
    ? [
        { icon: Landmark, title: t('bankStep1'), body: t('bankStep1Sub') },
        { icon: MessageSquare, title: t('bankStep2'), body: t('bankStep2Sub', { name: owner }) },
        { icon: Camera, title: t('stepPhotos'), body: t('stepPhotosSub') },
        { icon: KeyRound, title: t('stepReturn'), body: t('stepReturnSub') },
      ]
    : [
        { icon: MessageSquare, title: t('stepConfirms', { name: owner }), body: t('stepConfirmsSub') },
        { icon: Smartphone, title: t('stepNumber'), body: t('stepNumberSub') },
        { icon: Camera, title: t('stepPhotos'), body: t('stepPhotosSub') },
        { icon: KeyRound, title: t('stepReturn'), body: t('stepReturnSub') },
      ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-[640px] px-4 pb-16 pt-[calc(var(--nav-height)_+_2.5rem)]"
    >
      <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-brand-wash text-brand">
        <Check size={24} strokeWidth={2.5} aria-hidden />
      </span>
      <h1 className="font-display text-[clamp(2rem,5vw,2.75rem)] font-bold leading-[1.1] tracking-[-0.02em] text-ink">
        {isBankTransfer ? t('proofReceived') : t('requestSent', { name: owner })}
      </h1>
      <p className="mt-3 text-[17px] leading-7 text-ink-soft">
        {isBankTransfer ? t('bankIntro') : t('directIntro', { name: owner })}
      </p>

      {/* Car and reference */}
      <div className="mt-7 flex flex-wrap items-center gap-4 rounded-[1.25rem] border border-sand-dark bg-white p-4">
        {booking.car.coverPhotoUrl && (
          <Image
            loader={cloudinaryLoader}
            src={booking.car.coverPhotoUrl}
            alt=""
            width={88}
            height={64}
            className="h-16 w-[88px] shrink-0 rounded-xl object-cover"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink">
            {booking.car.make} {booking.car.model} · {fmt(startDate)} – {fmt(endDate)}
          </p>
          <p className="text-sm text-ink-soft">
            {booking.pickupLocation}
            {booking.withDriver && <> · {t('driverIncluded')}</>}
          </p>
          <p className="text-sm text-ink-soft">
            {t('payAtPickupShort', { amount: formatMoney(booking.rentalDueAtPickup + booking.depositAmount) })}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-ink-soft">{t('bookingRef')}</p>
          <button
            type="button"
            onClick={copyRef}
            className="inline-flex items-center gap-1.5 font-bold tracking-wide text-ink hover:text-brand"
            aria-label={t('copyRef')}
          >
            {booking.reference}
            {copied ? <Check size={14} className="text-brand" /> : <Copy size={14} className="text-ink-soft" />}
          </button>
        </div>
      </div>

      {/*
        Where the confirmation went. A renter types their own number and nobody
        checks it; showing it back at the one moment they are paying attention
        catches a typo while it is still theirs to fix.
      */}
      <p className="mt-3 text-sm text-ink-soft">
        {t('sentToNumber', { phone: booking.client.phone })}{' '}
        <Link href={`/dashboard/bookings/${booking.id}`} className="font-semibold text-brand underline">
          {t('wrongNumber')}
        </Link>
      </p>

      {/* What happens next */}
      <div className="mt-6 rounded-[1.25rem] border border-sand-dark bg-white p-5">
        <h2 className="mb-4 text-base font-bold text-ink">{t('whatHappensNext')}</h2>
        <ol className="flex flex-col gap-4">
          {steps.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="flex items-start gap-3">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  i === 0 ? 'bg-accent/20 text-accent-ink' : 'bg-bone text-ink-soft'
                }`}
              >
                <Icon size={15} aria-hidden />
              </span>
              <div>
                <p className="text-[15px] font-semibold text-ink">{title}</p>
                <p className="text-sm text-ink-soft">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Money */}
      <div className="mt-4 rounded-[1.25rem] border border-sand-dark bg-white p-5">
        <h2 className="mb-3 text-base font-bold text-ink">{t('paymentSummary')}</h2>
        <PriceLine label={t('baseRental')} value={formatMoney(booking.baseAmount)} />
        {booking.driverSurchargeTotal > 0 && (
          <PriceLine label={t('driverSurcharge')} value={formatMoney(booking.driverSurchargeTotal)} />
        )}
        {booking.deliveryFee > 0 && (
          <PriceLine label={t('deliveryFee')} value={formatMoney(booking.deliveryFee)} />
        )}
        <div className="my-2 border-t border-sand-dark pt-2">
          <PriceLine label={t('tripPrice')} value={formatMoney(booking.subtotal)} bold />
        </div>
        <div className="my-2 flex items-center justify-between rounded-xl bg-brand-wash px-3 py-2.5">
          <span className="text-sm font-semibold text-brand">
            {booking.feeCollected ? feeLabel(t, booking) : t('bookingFeeNotCharged')}
          </span>
          <span className="text-sm font-bold text-brand">{formatMoney(booking.bookingFee)}</span>
        </div>
        <PriceLine label={t('rentalToOwner')} value={formatMoney(booking.rentalDueAtPickup)} />
        {booking.depositAmount > 0 && (
          <PriceLine label={t('depositToOwner')} value={formatMoney(booking.depositAmount)} />
        )}
        <div className="mt-2 border-t border-sand-dark pt-3">
          <PriceLine
            label={t('totalAtPickup')}
            value={formatMoney(booking.rentalDueAtPickup + booking.depositAmount)}
            bold
            large
          />
        </div>
      </div>

      {booking.client.isGuest && (
        <div className="mt-4 flex items-start gap-3 rounded-[1.25rem] bg-brand-darkest p-5 text-white">
          <Smartphone size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div>
            <p className="text-sm font-semibold">{t('accountCreated')}</p>
            <p className="text-sm leading-relaxed text-brand-tint">
              {t('accountCreatedBody', { phone: booking.client.phone })}
            </p>
          </div>
        </div>
      )}

      <div className="mt-7 flex flex-wrap gap-3">
        <Link href={`/dashboard/bookings/${booking.id}`} className="btn btn-primary">
          {t('viewMyTrip')}
        </Link>
        <Link href="/cars" className="btn btn-secondary">
          {t('browseMoreCars')}
        </Link>
      </div>
    </motion.div>
  )
}

// ─── Small helper components ──────────────────────────────────────────────────

function PriceLine({
  label,
  value,
  bold = false,
  large = false,
}: {
  label: string
  value: string
  bold?: boolean
  large?: boolean
}) {
  return (
    <div className="flex justify-between items-center py-0.5">
      <span className={`${bold ? 'font-semibold text-ink' : 'text-ink-soft'} text-sm`}>{label}</span>
      <span className={`${large ? 'text-lg' : 'text-sm'} ${bold ? 'font-bold text-ink' : 'text-ink'}`}>
        {value}
      </span>
    </div>
  )
}

/** How the booking fee was paid: in money, and with any promo code or credit. */
function feeLabel(
  t: (key: string, values?: Record<string, string>) => string,
  b: { feeCreditApplied: number; promoDiscount: number },
): string {
  const credit = formatMoney(b.feeCreditApplied)
  const promo = formatMoney(b.promoDiscount)
  if (b.promoDiscount > 0 && b.feeCreditApplied > 0) return t('bookingFeePaidWithPromoAndCredit', { promo, credit })
  if (b.promoDiscount > 0) return t('bookingFeePaidWithPromo', { promo })
  if (b.feeCreditApplied > 0) return t('bookingFeePaidWithCredit', { credit })
  return t('bookingFeePaidOnline')
}
