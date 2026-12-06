'use client'

/**
 * components/booking/RateTiers.tsx
 *
 * The three rates a car has, each shown as a price per day, with the one the
 * renter's dates fall into highlighted. Renters don't choose a rate: the
 * number of days decides it (lib/booking/pricing → rentalTypeForDays).
 */

import { useTranslations } from 'next-intl'
import { formatMoney } from '@/lib/currency'
import { perDayRates, rentalTypeForDays, WEEKLY_RATE_FROM_DAYS, MONTHLY_RATE_FROM_DAYS } from '@/lib/booking/pricing'
import { Check } from 'lucide-react'

interface RateTiersProps {
  pricing: {
    perDayInCity: number
    perDayOutsideCity: number
    perWeekInCity: number
    perWeekOutsideCity: number
    perMonth: number
  } | null
  /** Number of days booked, or null before dates are picked. */
  days: number | null
  tripScope: 'IN_CITY' | 'OUTSIDE_CITY' | null
}

export function RateTiers({ pricing, days, tripScope }: RateTiersProps) {
  const t = useTranslations('booking')
  if (!pricing) return null
  const r = perDayRates(pricing)
  const outside = tripScope === 'OUTSIDE_CITY'
  const active = days ? rentalTypeForDays(days) : null

  const tiers = [
    { id: 'PER_DAY' as const, range: t('tierDays', { to: WEEKLY_RATE_FROM_DAYS - 1 }), name: t('tierDaily'), rate: outside ? r.dayOutsideCity : r.dayInCity },
    { id: 'PER_WEEK' as const, range: t('tierWeeks', { from: WEEKLY_RATE_FROM_DAYS, to: MONTHLY_RATE_FROM_DAYS - 1 }), name: t('tierWeekly'), rate: outside ? r.weekOutsideCity : r.weekInCity },
    { id: 'PER_MONTH' as const, range: t('tierMonths', { from: MONTHLY_RATE_FROM_DAYS }), name: t('tierMonthly'), rate: r.month },
  ]

  return (
    <div>
      <p className="text-sm font-semibold text-ink">{t('tiersTitle')}</p>
      <p className="mt-0.5 text-sm text-ink-soft">{t('tiersSub')}</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-3">
        {tiers.map((tier) => {
          const on = active === tier.id
          return (
            <li
              key={tier.id}
              aria-current={on ? 'true' : undefined}
              className={`rounded-xl border-2 px-4 py-3 ${on ? 'border-brand bg-brand-wash' : 'border-sand-dark'}`}
            >
              <p className={`flex items-center gap-1.5 text-sm font-bold ${on ? 'text-brand' : 'text-ink'}`}>
                {on && <Check className="h-4 w-4" aria-hidden />}
                {tier.name}
              </p>
              <p className="mt-0.5 text-[15px] font-semibold text-ink">
                {t('tierPerDay', { amount: formatMoney(tier.rate) })}
              </p>
              <p className="text-xs text-ink-soft">{tier.range}</p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
