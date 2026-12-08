'use client'

/**
 * components/trip/BookingDetailView.tsx
 *
 * Full booking detail view shown to both client and owner.
 * Adapts based on viewerRole — different CTAs, different context.
 *
 * Sections:
 * 1. Status banner + timeline
 * 2. Car + trip summary
 * 3. Active trip actions (return confirm / report problem)
 * 4. Deposit status card
 * 5. Condition photos
 * 6. Dispute info (if open)
 * 7. Review prompt (if completed + no review yet)
 */

import { useTranslations, useLocale } from 'next-intl'
import Image from "next/image";
import cloudinaryLoader from "@/lib/cloudinary-loader";
import {
  Car, CalendarDays, MapPin, Fuel, CheckCircle2,
  AlertTriangle, Clock, Star, Phone,
  FileSignature,
} from 'lucide-react'
import { formatMoney } from '@/lib/currency'
import { ReturnConfirmPanel } from './ReturnConfirmPanel'
import { DisputePanel } from './DisputePanel'
import { DepositStatusCard } from './DepositStatusCard'
import { BookingStatusTimeline } from './BookingStatusTimeline'
import { ConditionPhotoGrid } from './ConditionPhotoGrid'
import { Link } from "@/i18n/navigation";

// Re-use the type from the server component
interface BookingDetailViewProps {
  booking: {
    id: string
    reference: string
    status: string
    rentalType: string
    tripScope: string | null
    startDate: string
    endDate: string
    withDriver: boolean
    baseAmount: number
    driverSurchargeTotal: number
    deliveryFee: number
    subtotal: number
    /** ZuriDrive's booking fee on this trip. */
    bookingFee: number
    /** Part of the fee paid with earlier credit. */
    feeCreditApplied: number
    promoDiscount: number
    /** False while online payments are off: the fee is not charged. */
    feeCollected: boolean
    /** Rental the renter pays the owner at pickup, deposit aside. */
    rentalDueAtPickup: number
    depositAmount: number
    /** Credit the renter got back from this booking's fee, if it fell through. */
    creditIssued: number
    clientConfirmedReturn: boolean
    ownerConfirmedReturn: boolean
    conditionPhotosDeleteAt: string | null
    car: {
      make: string
      model: string
      year: number
      coverPhotoUrl: string | null
      fuelPolicyType: string | null
      fuelRefuelFee: number | null
      ownerName: string
      ownerId: string
      ownerPhone: string
    }
    client: { id: string; name: string; phone: string }
    pickupLocation: string | null
    payment: { status: string; method: string; amount: number; confirmedAt: string | null } | null
    deposit: {
      id: string
      amount: number
      status: string
      releasedAt: string | null
      withheldAmount: number | null
      releasedAmount: number | null
      movements: Array<{ type: string; amount: number; reason: string; createdAt: string }>
    } | null
    conditionPhotos: Array<{ id: string; url: string; phase: string; uploadedBy: string; createdAt: string }>
    dispute: { id: string; category: string; description: string; status: string; openedAt: string } | null
    hasReviewed: boolean
    viewerRole: 'CLIENT' | 'OWNER'
    /** A rental agreement was accepted with this booking (lib/agreement.ts). */
    hasAgreement?: boolean
  }
  /** Extra actions under the main column, e.g. cancelling. */
  footer?: React.ReactNode
}

// Status display config
// labelKey, not label — module scope has no translator.
const STATUS_CONFIG: Record<string, { labelKey: string; color: string; bg: string; icon: React.ElementType }> = {
  PENDING_PAYMENT:            { labelKey: 'statusPendingPayment',   color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200',  icon: Clock },
  PAYMENT_CONFIRMED:          { labelKey: 'statusPaymentConfirmed', color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200',    icon: CheckCircle2 },
  AWAITING_OWNER_CONFIRMATION:{ labelKey: 'statusAwaitingOwner',    color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200',icon: Clock },
  CONFIRMED:                  { labelKey: 'statusConfirmed',        color: 'text-brand',  bg: 'bg-brand-wash border-brand/20',  icon: CheckCircle2 },
  ACTIVE:                     { labelKey: 'statusActive',           color: 'text-brand',      bg: 'bg-emerald-50 border-emerald-300', icon: Car },
  COMPLETED:                  { labelKey: 'statusCompleted',        color: 'text-ink-muted',  bg: 'bg-bone border-sand-dark',  icon: CheckCircle2 },
  CANCELLED:                  { labelKey: 'statusCancelled',        color: 'text-red-700',    bg: 'bg-red-50 border-red-200',      icon: AlertTriangle },
  DISPUTED:                   { labelKey: 'statusDisputed',         color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200',icon: AlertTriangle },
}

export function BookingDetailView({ booking, footer }: BookingDetailViewProps) {
  const t = useTranslations('trip')
  const te = useTranslations('enum')
  const tAgreement = useTranslations('agreement.ui')
  const locale = useLocale()
  const statusConfig = STATUS_CONFIG[booking.status] ?? STATUS_CONFIG.CONFIRMED
  const StatusIcon = statusConfig.icon

  const startDate = new Date(booking.startDate)
  const endDate = new Date(booking.endDate)
  const formatDate = (d: Date) =>
    d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })

  const isActive = booking.status === 'ACTIVE'
  const isCompleted = booking.status === 'COMPLETED'
  const isDisputed = booking.status === 'DISPUTED'

  const other = booking.viewerRole === 'CLIENT' ? booking.car.ownerName : booking.client.name
  const otherPhone = booking.viewerRole === 'CLIENT' ? booking.car.ownerPhone : booking.client.phone

  return (
    <div className="mx-auto max-w-6xl">
      {/* ── Header ── */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-1 text-sm text-ink-soft">{t('bookingRef', { reference: booking.reference })}</p>
          <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">
            {other} · {booking.car.make} {booking.car.model}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${statusConfig.bg} ${statusConfig.color}`}>
            <StatusIcon size={15} aria-hidden />
            {t(statusConfig.labelKey)}
          </span>
          {booking.hasAgreement && (
            <Link href={`/agreement/${booking.id}`} className="btn btn-secondary btn-sm">
              <FileSignature size={14} aria-hidden />
              {tAgreement('viewLink')}
            </Link>
          )}
          {otherPhone && (
            <a href={`tel:${otherPhone}`} className="btn btn-secondary btn-sm">
              <Phone size={14} aria-hidden />
              {booking.viewerRole === 'CLIENT' ? t('callOwner') : t('callClient')}
            </a>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        {/* ── Main column ── */}
        <div className="space-y-5">
          <div className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
            <h2 className="mb-4 text-base font-bold text-ink">{t('tripProgress')}</h2>
            <BookingStatusTimeline status={booking.status} />
          </div>

          {isActive && !isDisputed && (
            <ReturnConfirmPanel
              bookingId={booking.id}
              bookingRef={booking.reference}
              viewerRole={booking.viewerRole}
              clientConfirmed={booking.clientConfirmedReturn}
              ownerConfirmed={booking.ownerConfirmedReturn}
            />
          )}

          {(isDisputed || booking.dispute) && booking.dispute && (
            <DisputePanel dispute={booking.dispute} viewerRole={booking.viewerRole} />
          )}

          {booking.conditionPhotos.length > 0 && (
            <ConditionPhotoGrid photos={booking.conditionPhotos} deleteAt={booking.conditionPhotosDeleteAt} />
          )}

          {isCompleted && !booking.hasReviewed && booking.viewerRole === 'CLIENT' && (
            <div className="rounded-[1.25rem] bg-brand-darkest p-5 text-white">
              <div className="flex items-start gap-3">
                <Star size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                <div className="flex-1">
                  <p className="mb-1 text-[15px] font-semibold">{t('howWasTrip')}</p>
                  <p className="mb-3 text-sm text-brand-tint">{t('reviewHelps')}</p>
                  <Link href={`/dashboard/bookings/${booking.id}/review`} className="btn btn-accent btn-sm">
                    <Star size={14} aria-hidden />
                    {t('leaveReview')}
                  </Link>
                </div>
              </div>
            </div>
          )}

          {footer}
        </div>

        {/* ── Side column ── */}
        <aside className="space-y-5">
          <div className="overflow-hidden rounded-[1.25rem] border border-sand-dark bg-white">
            <div className="flex items-center gap-3 border-b border-sand-dark p-4">
              {booking.car.coverPhotoUrl ? (
                <Image
                  loader={cloudinaryLoader}
                  src={booking.car.coverPhotoUrl}
                  alt=""
                  width={88}
                  height={64}
                  className="h-16 w-[88px] shrink-0 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-16 w-[88px] shrink-0 items-center justify-center rounded-xl bg-bone">
                  <Car size={22} className="text-ink-soft" aria-hidden />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-bold text-ink">
                  {booking.car.make} {booking.car.model} · {booking.car.year}
                </p>
                <p className="truncate text-sm text-ink-soft">
                  {booking.viewerRole === 'CLIENT'
                    ? t('ownerLabel', { name: booking.car.ownerName })
                    : t('clientLabel', { name: booking.client.name })}
                </p>
              </div>
            </div>

            <div className="space-y-3 p-4">
              <TripRow icon={CalendarDays} label={t('rowPickup')} value={formatDate(startDate)} />
              <TripRow icon={CalendarDays} label={t('rowReturn')} value={formatDate(endDate)} />
              {booking.pickupLocation && (
                <TripRow icon={MapPin} label={t('rowLocation')} value={booking.pickupLocation} />
              )}
              {booking.car.fuelPolicyType && (
                <TripRow
                  icon={Fuel}
                  label={t('rowFuelPolicy')}
                  value={te(`fuelPolicyLong.${booking.car.fuelPolicyType}` as never)}
                />
              )}
              {booking.withDriver && <TripRow icon={Car} label={t('rowDriver')} value={t('driverIncluded')} />}
            </div>

            <div className="space-y-1.5 border-t border-sand-dark p-4">
              <p className="mb-2 text-sm font-bold text-ink">{t('paymentBreakdown')}</p>
              <PriceRow label={t('baseRental')} value={formatMoney(booking.baseAmount)} />
              {booking.driverSurchargeTotal > 0 && (
                <PriceRow label={t('driverSurcharge')} value={formatMoney(booking.driverSurchargeTotal)} />
              )}
              {booking.deliveryFee > 0 && <PriceRow label={t('delivery')} value={formatMoney(booking.deliveryFee)} />}
              <PriceRow label={t('tripPrice')} value={formatMoney(booking.subtotal)} bold />
              <PriceRow
                label={
                  booking.feeCollected
                    ? booking.promoDiscount > 0 && booking.feeCreditApplied > 0
                      ? t('bookingFeePaidWithPromoAndCredit', {
                          promo: formatMoney(booking.promoDiscount),
                          credit: formatMoney(booking.feeCreditApplied),
                        })
                      : booking.promoDiscount > 0
                        ? t('bookingFeePaidWithPromo', { promo: formatMoney(booking.promoDiscount) })
                        : booking.feeCreditApplied > 0
                          ? t('bookingFeePaidWithCredit', { credit: formatMoney(booking.feeCreditApplied) })
                          : t('bookingFeePaidOnline')
                    : t('bookingFeeNotCharged')
                }
                value={`−${formatMoney(booking.bookingFee)}`}
                muted
              />
              <PriceRow
                label={booking.viewerRole === 'OWNER' ? t('rentalYouReceive') : t('rentalToOwner')}
                value={formatMoney(booking.rentalDueAtPickup)}
              />
              {booking.depositAmount > 0 && (
                <PriceRow label={t('depositToOwner')} value={formatMoney(booking.depositAmount)} muted />
              )}
              <div className="border-t border-sand-dark pt-2">
                <PriceRow
                  label={booking.viewerRole === 'OWNER' ? t('totalYouReceive') : t('totalAtPickup')}
                  value={formatMoney(booking.rentalDueAtPickup + booking.depositAmount)}
                  bold
                  large
                />
              </div>
              {booking.creditIssued > 0 && (
                <p className="pt-2 text-xs text-brand">
                  {booking.viewerRole === 'OWNER'
                    ? t('feeBecameCreditOwner', { amount: formatMoney(booking.creditIssued) })
                    : t('feeBecameCredit', { amount: formatMoney(booking.creditIssued) })}
                </p>
              )}
            </div>
          </div>

          {booking.deposit && <DepositStatusCard deposit={booking.deposit} />}
        </aside>
      </div>
    </div>
  )
}

// ─── Helper sub-components ────────────────────────────────────────────────────

function TripRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-lg bg-bone flex items-center justify-center flex-shrink-0">
        <Icon size={13} className="text-ink-soft" />
      </div>
      <div>
        <p className="text-xs text-ink-soft font-medium">{label}</p>
        <p className="text-sm text-ink font-medium">{value}</p>
      </div>
    </div>
  )
}

function PriceRow({
  label, value, bold = false, large = false, muted = false,
}: {
  label: string; value: string; bold?: boolean; large?: boolean; muted?: boolean
}) {
  return (
    <div className="flex justify-between items-center py-0.5">
      <span className={`text-sm ${bold ? 'font-semibold text-ink' : 'text-ink-soft'}`}>
        {label}
      </span>
      <span className={`whitespace-nowrap ${large ? 'text-lg' : 'text-sm'} ${bold ? 'font-bold text-ink' : muted ? 'text-ink-soft' : 'text-ink'}`}>
        {value}
      </span>
    </div>
  )
}

