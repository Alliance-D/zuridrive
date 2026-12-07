'use client'

/**
 * A popup, shown at most once to each person: remembered in the browser, and
 * for a signed-in person on the server too, so it doesn't follow them to
 * another device. Counted as seen when it opens, not when it's closed.
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { X } from 'lucide-react'
import type { ShownPromotion } from '@/lib/promotions'
import { CodeChip, PromoLink, seenKey } from './PromoParts'

/** Long enough that the page is read first. */
const DELAY_MS = 2500

export function PromoPopup({ promo }: { promo: ShownPromotion }) {
  const t = useTranslations('promotions')
  const [open, setOpen] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    try {
      if (localStorage.getItem(seenKey(promo.id))) return
    } catch {
      return // No storage: we can't promise "once", so don't show it.
    }
    const timer = setTimeout(() => {
      setOpen(true)
      try { localStorage.setItem(seenKey(promo.id), 'seen') } catch {}
      fetch(`/api/promotions/${promo.id}/seen`, { method: 'POST' }).catch(() => {})
    }, DELAY_MS)
    return () => clearTimeout(timer)
  }, [promo.id])

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="promo-popup-title"
        className="relative w-full max-w-md overflow-hidden rounded-[1.25rem] bg-white shadow-xl"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-3 top-3 z-10 rounded-full bg-white/90 p-1.5 text-ink-soft hover:text-ink"
          aria-label={t('close')}
        >
          <X size={18} aria-hidden />
        </button>
        {promo.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={promo.imageUrl} alt="" className="h-44 w-full object-cover" />
        )}
        <div className="p-6">
          <h2 id="promo-popup-title" className="pr-8 text-xl font-bold text-ink">{promo.title}</h2>
          {promo.body && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{promo.body}</p>}
          {promo.promoCode && (
            <div className="mt-4 flex items-center gap-2 text-sm text-ink-soft">
              {t('useCode')} <CodeChip code={promo.promoCode} />
            </div>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
              {t('notNow')}
            </button>
            {promo.href && (
              <PromoLink href={promo.href} className="btn btn-primary no-underline" onClick={() => setOpen(false)}>
                {promo.cta || t('learnMore')}
              </PromoLink>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
