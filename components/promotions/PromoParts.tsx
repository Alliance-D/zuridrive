'use client'

/** Pieces shared by the banner, popup and home cards. */

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Copy } from 'lucide-react'
import { Link } from '@/i18n/navigation'

/** A path on this site goes through the locale-aware Link; a full address opens in a new tab. */
export function PromoLink({
  href,
  className,
  children,
  onClick,
}: {
  href: string
  className?: string
  children: React.ReactNode
  onClick?: () => void
}) {
  if (href.startsWith('/')) {
    return (
      <Link href={href} className={className} onClick={onClick}>
        {children}
      </Link>
    )
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>
      {children}
    </a>
  )
}

/** The promo code, with a button that copies it. */
export function CodeChip({ code, tone = 'light' }: { code: string; tone?: 'light' | 'dark' }) {
  const t = useTranslations('promotions')
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(code).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        })
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1 font-mono text-sm font-bold tracking-wide ${
        tone === 'dark' ? 'border-white/50 text-white' : 'border-brand/40 text-brand'
      }`}
      aria-label={t('copyCode', { code })}
    >
      {code}
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      <span className="sr-only" aria-live="polite">{copied ? t('copied') : ''}</span>
    </button>
  )
}

/** Remembered in this browser: promotions this visitor has closed or seen. */
export function seenKey(id: string) {
  return `zd-promo-${id}`
}
