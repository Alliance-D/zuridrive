/** Promotion cards on the home page. */

import { ArrowRight, Megaphone } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import type { ShownPromotion } from '@/lib/promotions'
import { CodeChip, PromoLink } from './PromoParts'

export async function PromoCards({ cards, locale }: { cards: ShownPromotion[]; locale: string }) {
  if (cards.length === 0) return null
  const t = await getTranslations({ locale, namespace: 'promotions' })
  return (
    <div className={`mb-8 grid gap-5 ${cards.length > 1 ? 'lg:grid-cols-2' : ''}`}>
      {cards.map((c) => (
        <article
          key={c.id}
          className="flex overflow-hidden rounded-[1.25rem] border border-sand-dark bg-white"
        >
          {c.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.imageUrl} alt="" className="hidden w-40 shrink-0 object-cover sm:block" />
          )}
          <div className="flex flex-1 flex-col p-5">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-brand">
              <Megaphone size={13} aria-hidden /> {t('fromZuriDrive')}
            </p>
            <h3 className="text-lg font-bold text-ink">{c.title}</h3>
            {c.body && <p className="mt-1 text-sm leading-relaxed text-ink-soft">{c.body}</p>}
            {(c.promoCode || c.href) && (
              <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
                {c.promoCode && <CodeChip code={c.promoCode} />}
                {c.href && (
                  <PromoLink href={c.href} className="flex items-center gap-1 text-sm font-semibold text-brand no-underline hover:underline">
                    {c.cta || t('learnMore')} <ArrowRight size={14} aria-hidden />
                  </PromoLink>
                )}
              </div>
            )}
          </div>
        </article>
      ))}
    </div>
  )
}
