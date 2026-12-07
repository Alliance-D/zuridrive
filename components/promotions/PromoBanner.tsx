'use client'

/** A strip at the top of the page content. Closing it hides it in this browser. */

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight, Megaphone, X } from 'lucide-react'
import type { ShownPromotion } from '@/lib/promotions'
import { CodeChip, PromoLink, seenKey } from './PromoParts'

export function PromoBanner({ promo }: { promo: ShownPromotion }) {
  const t = useTranslations('promotions')
  const [closed, setClosed] = useState(false)

  useEffect(() => {
    try {
      if (localStorage.getItem(seenKey(promo.id)) === 'closed') setClosed(true)
    } catch {}
  }, [promo.id])

  if (closed) return null

  return (
    <div className="rounded-xl border border-brand/15 bg-brand-wash">
      <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
        <Megaphone size={16} className="hidden shrink-0 text-brand sm:block" aria-hidden />
        <p className="min-w-0 flex-1 text-ink">
          <span className="font-semibold">{promo.title}</span>
          {promo.body && <span className="text-ink-soft"> {promo.body}</span>}
        </p>
        {promo.promoCode && <CodeChip code={promo.promoCode} />}
        {promo.href && (
          <PromoLink
            href={promo.href}
            className="hidden shrink-0 items-center gap-1 font-semibold text-brand no-underline hover:underline sm:flex"
          >
            {promo.cta || t('learnMore')} <ArrowRight size={14} aria-hidden />
          </PromoLink>
        )}
        <button
          type="button"
          onClick={() => {
            setClosed(true)
            try { localStorage.setItem(seenKey(promo.id), 'closed') } catch {}
          }}
          className="shrink-0 rounded-md p-1 text-ink-soft hover:text-ink"
          aria-label={t('close')}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      {promo.href && (
        <div className="px-4 pb-2.5 sm:hidden">
          <PromoLink href={promo.href} className="flex items-center gap-1 text-sm font-semibold text-brand no-underline">
            {promo.cta || t('learnMore')} <ArrowRight size={14} aria-hidden />
          </PromoLink>
        </div>
      )}
    </div>
  )
}
