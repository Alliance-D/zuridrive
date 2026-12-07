'use client'

/**
 * The promo code box on the payment step. Checks the code with the server and
 * reports the discount on the booking fee; the booking checks it again.
 */

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Tag, X } from 'lucide-react'
import { formatMoney } from '@/lib/currency'

export interface AppliedPromo {
  code: string
  discount: number
  /** The fee the discount was worked out on. */
  fee: number
}

const REASONS = [
  'unknown', 'notStarted', 'expired', 'usedUp', 'alreadyUsed',
  'firstBookingOnly', 'currency', 'budget', 'noFee', 'tooMany',
] as const
type Reason = (typeof REASONS)[number]

export function promoReasonKey(reason: string | undefined): `promoErr_${Reason}` {
  const r = (REASONS as readonly string[]).includes(reason ?? '') ? (reason as Reason) : 'unknown'
  return `promoErr_${r}`
}

export function PromoCodeField({
  carId,
  fee,
  applied,
  onChange,
}: {
  carId: string
  fee: number
  applied: AppliedPromo | null
  onChange: (promo: AppliedPromo | null) => void
}) {
  const t = useTranslations('booking')
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function apply() {
    if (!text.trim()) return
    setChecking(true)
    setError(null)
    try {
      const res = await fetch('/api/promo/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: text, fee, carId }),
      })
      const data = await res.json().catch(() => ({}))
      if (data.ok) {
        onChange({ code: data.code, discount: data.discount, fee })
        setText('')
        setOpen(false)
      } else {
        setError(t(promoReasonKey(data.reason)))
      }
    } catch {
      setError(t('promoErr_network'))
    } finally {
      setChecking(false)
    }
  }

  if (applied) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-brand/20 bg-brand-wash px-3 py-2.5">
        <span className="flex items-center gap-2 text-sm font-semibold text-brand">
          <Tag size={15} aria-hidden />
          {t('promoApplied', { code: applied.code, amount: formatMoney(applied.discount) })}
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink"
        >
          <X size={13} aria-hidden /> {t('promoRemove')}
        </button>
      </div>
    )
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
      >
        <Tag size={15} aria-hidden /> {t('promoHave')}
      </button>
    )
  }

  return (
    <div>
      <label htmlFor="promo-code" className="mb-1.5 block text-sm font-semibold text-ink">
        {t('promoLabel')}
      </label>
      <div className="flex gap-2">
        <input
          id="promo-code"
          value={text}
          onChange={(e) => { setText(e.target.value.toUpperCase()); setError(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply() } }}
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={40}
          className="input flex-1 uppercase"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'promo-error' : undefined}
        />
        <button type="button" onClick={apply} disabled={checking || !text.trim()} className="btn btn-secondary shrink-0">
          {checking ? t('promoChecking') : t('promoApply')}
        </button>
      </div>
      {error && (
        <p id="promo-error" role="alert" className="mt-1.5 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
