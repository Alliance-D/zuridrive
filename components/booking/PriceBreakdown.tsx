'use client'

/**
 * components/booking/PriceBreakdown.tsx
 *
 * Real-time itemized price breakdown.
 * Updates instantly on every selection change — no debounce needed
 * since calculateBookingPrice is a pure function.
 *
 * The same split as the payment step (see lib/booking/fee.ts): the trip
 * price, then the booking fee (paid online, or not charged while payments are
 * off), then what is handed to the owner at pickup: the rest of the rental
 * plus any deposit.
 */

import { formatMoney } from '@/lib/currency'
import { useTranslations } from 'next-intl'
import { getDepositCopy } from '@/lib/deposit-copy';
import { CalendarDays } from 'lucide-react';
import type { PricingBreakdown } from '@/lib/booking/pricing'
import { Info } from 'lucide-react'
import Image from 'next/image'
import cloudinaryLoader from '@/lib/cloudinary-loader'

interface PriceBreakdownProps {
  pricing: PricingBreakdown | null
  car: {
    make: string
    model: string
    year: number
    pricing: { depositEnabled: boolean; depositAmount: number } | null
    coverPhotoUrl?: string | null
    ownerName?: string | null
    /** Hours the owner has to answer a request (admin setting). */
    confirmHours: number
  }
  form: {
    rentalType: 'PER_DAY' | 'PER_WEEK' | 'PER_MONTH'
    tripScope: 'IN_CITY' | 'OUTSIDE_CITY' | null
    startDate: Date | null
    endDate: Date | null
    withDriver: boolean
  }
}

export function PriceBreakdown({ pricing, car, form }: PriceBreakdownProps) {
  // Client component, so read the browser-side mirror.
  const depositCopy = getDepositCopy({ client: true });
  const t = useTranslations('booking')
  const td = useTranslations('deposit')
  const hasDates = form.startDate && form.endDate
  const live = depositCopy.heldBy === 'platform'
  const rentalAtPickup = pricing ? pricing.subtotalBeforeDeposit - pricing.commissionAmount : 0
  const atPickup =
    rentalAtPickup + (pricing && pricing.depositEnabled ? pricing.depositAmount : 0)

  /**
   * "3 days × RWF 25,000 (in-city)" assembled in the reader's language. The
   * scope suffix is its own key rather than a word slotted into a sentence,
   * because it carries a leading space and parentheses that differ per locale.
   */
  function baseRateDetail(d: NonNullable<typeof pricing>['baseRateDetail']) {
    const scope =
      d.scope === 'OUTSIDE_CITY'
        ? t('scopeOutsideCity')
        : d.scope === 'IN_CITY'
          ? t('scopeInCity')
          : ''
    const key =
      d.unit === 'WEEK'
        ? 'baseRateWeek'
        : d.unit === 'MONTH'
          ? 'baseRateMonth'
          : 'baseRateDay'
    return t(key, { count: d.count, rate: formatMoney(d.rate), scope })
  }

  return (
    <div className="bg-white rounded-[1.25rem] border border-sand-dark overflow-hidden">
      <div className="flex items-center gap-3 p-4 border-b border-sand-dark">
        {car.coverPhotoUrl && (
          <Image
            loader={cloudinaryLoader}
            src={car.coverPhotoUrl}
            alt=""
            width={88}
            height={64}
            className="h-16 w-[88px] shrink-0 rounded-xl object-cover"
          />
        )}
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold text-ink">{car.make} {car.model} · {car.year}</p>
          {car.ownerName && <p className="truncate text-xs text-ink-soft">{car.ownerName}</p>}
        </div>
      </div>

      <div className="px-5 py-4 space-y-1">
        {!hasDates ? (
          <div className="py-6 text-center">
            <div className="w-12 h-12 bg-brand-wash rounded-full flex items-center justify-center mx-auto mb-3">
              <CalendarDays className="h-6 w-6 text-brand" aria-hidden />
            </div>
            <p className="text-ink-soft text-sm">{t("selectDatesForPricing")}</p>
          </div>
        ) : !pricing ? (
          <div className="space-y-3 py-2 animate-pulse">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex justify-between items-center">
                <div className="h-3 bg-sand-dark rounded w-28" />
                <div className="h-3 bg-sand-dark rounded w-20" />
              </div>
            ))}
          </div>
        ) : (
          <>
            <LineItem
              label={t('baseRateLine', { detail: baseRateDetail(pricing.baseRateDetail) })}
              value={formatMoney(pricing.baseAmount)}
            />
            {pricing.driverSurchargeTotal > 0 && (
              <LineItem
                label={t('driverLine', {
                  count: pricing.driverSurcharge?.count ?? 0,
                  rate: formatMoney(pricing.driverSurcharge?.rate ?? 0),
                })}
                value={formatMoney(pricing.driverSurchargeTotal)}
              />
            )}
            {pricing.deliveryFee > 0 && (
              <LineItem label={t('deliveryFee')} value={formatMoney(pricing.deliveryFee)} />
            )}
            <div className="border-t border-sand-dark my-2 pt-2">
              <LineItem label={t("tripPrice")} value={formatMoney(pricing.subtotalBeforeDeposit)} bold />
            </div>

            {/* Paid now */}
            <div className="flex justify-between items-center rounded-xl bg-brand-wash px-3 py-2.5 mt-2">
              <span className="text-sm font-semibold text-brand">{t("bookingFeeLine", { rate: pricing.commissionRate })}</span>
              <span className="text-sm font-bold text-brand">
                {live ? formatMoney(pricing.commissionAmount) : t("notChargedYet")}
              </span>
            </div>

            {/* At pickup */}
            <div className="mt-3 space-y-1">
              <LineItem label={t("rentalToOwner")} value={formatMoney(rentalAtPickup)} />
              {pricing.depositEnabled && pricing.depositAmount > 0 && (
                <LineItem label={t("depositToOwner")} value={formatMoney(pricing.depositAmount)} />
              )}
            </div>
            <div className="border-t border-sand-dark mt-3 pt-3 flex justify-between items-center">
              <span className="text-sm font-bold text-ink">{t("payOwnerAtPickup")}</span>
              <span className="text-lg font-bold text-ink">{formatMoney(atPickup)}</span>
            </div>
            {pricing.depositEnabled && pricing.depositAmount > 0 && (
              <p className="text-xs text-ink-soft mt-1">{td(depositCopy.explanationKey)}</p>
            )}
          </>
        )}
      </div>

      <div className="border-t border-sand-dark bg-bone px-5 py-3">
        <div className="flex items-start gap-1.5 text-ink-soft">
          <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
          <span className="text-xs">{live ? t('feeCreditRule', { hours: car.confirmHours }) : t('paidAtHandover')}</span>
        </div>
      </div>
    </div>
  )
}

function LineItem({
  label,
  value,
  bold = false,
}: {
  label: string
  value: string
  bold?: boolean
}) {
  return (
    <div className="flex justify-between items-start gap-3 py-0.5">
      <span className={`text-sm ${bold ? 'font-semibold text-ink' : 'text-ink-soft'} leading-snug`}>
        {label}
      </span>
      <span className={`text-sm ${bold ? 'font-semibold text-ink' : 'text-ink'} whitespace-nowrap`}>
        {value}
      </span>
    </div>
  )
}
