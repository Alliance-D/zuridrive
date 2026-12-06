'use client'

/**
 * components/FuelPolicyBadge.tsx
 *
 * The car's fuel policy with a short explanation, on the booking
 * configuration step. The wording is shared with the car page (carDetail.fuel*)
 * so both say the same thing in both languages. An owner's own description,
 * when there is one, replaces the standard explanation.
 */

import { useTranslations } from 'next-intl'
import { formatMoney } from '@/lib/currency'

type FuelPolicy = 'FULL_TO_FULL' | 'SAME_LEVEL' | 'FREE_TANK' | 'OWNER_HANDLES'

interface FuelPolicyBadgeProps {
  type: FuelPolicy
  refuelFee?: number
  description?: string
  compact?: boolean
}

const STYLE: Record<FuelPolicy, { color: string; bg: string; border: string }> = {
  FULL_TO_FULL: { color: 'text-brand', bg: 'bg-brand-wash', border: 'border-brand/20' },
  SAME_LEVEL: { color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  FREE_TANK: { color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  OWNER_HANDLES: { color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
}

export function FuelPolicyBadge({ type, refuelFee, description, compact = false }: FuelPolicyBadgeProps) {
  const tEnum = useTranslations('enum.fuelPolicy')
  const t = useTranslations('carDetail')
  const style = STYLE[type]
  if (!style) return null

  const label = {
    FULL_TO_FULL: tEnum('FULL_TO_FULL'),
    SAME_LEVEL: tEnum('SAME_LEVEL'),
    FREE_TANK: tEnum('FREE_TANK'),
    OWNER_HANDLES: tEnum('OWNER_HANDLES'),
  }[type]

  if (compact) {
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${style.bg} ${style.border} ${style.color}`}>
        {label}
      </span>
    )
  }

  const explanation = {
    FULL_TO_FULL: refuelFee
      ? t('fuelFullToFullFee', { amount: formatMoney(refuelFee) })
      : t('fuelFullToFull'),
    SAME_LEVEL: t('fuelSameLevel'),
    FREE_TANK: t('fuelFreeTank'),
    OWNER_HANDLES: t('fuelOwnerHandles'),
  }[type]

  return (
    <div className={`rounded-xl border px-4 py-3 ${style.bg} ${style.border}`}>
      <p className={`mb-1 text-sm font-semibold ${style.color}`}>{label}</p>
      <p className={`text-xs ${style.color} opacity-90 leading-relaxed`}>
        {description ?? explanation}
      </p>
    </div>
  )
}
