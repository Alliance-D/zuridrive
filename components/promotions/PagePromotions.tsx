/**
 * The banner and popup for one page, chosen for the visitor on the server.
 * Put it at the top of the page's content, below the fixed navbar's space;
 * `className` spaces it there. See lib/promotions.ts.
 */

import { getSession } from '@/lib/auth'
import { promotionsFor, type PromotionPage, type ShownPromotion } from '@/lib/promotions'
import { PromoBanner } from './PromoBanner'
import { PromoPopup } from './PromoPopup'

/** Loads what a page shows; the home page also needs the cards. */
export async function loadPromotions(page: PromotionPage, locale: string) {
  const session = await getSession()
  const user = session?.user?.id ? { id: session.user.id, role: session.user.role } : null
  return promotionsFor({ page, locale, user })
}

export function PagePromotions({
  banner,
  popup,
  className,
}: {
  banner: ShownPromotion | null
  popup: ShownPromotion | null
  className?: string
}) {
  return (
    <>
      {banner && (
        <div className={className}>
          <PromoBanner promo={banner} />
        </div>
      )}
      {popup && <PromoPopup promo={popup} />}
    </>
  )
}
