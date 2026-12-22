'use client'

/**
 * components/trip/OwnerConfirmBanner.tsx
 *
 * Sticky banner shown to owner when booking is AWAITING_OWNER_CONFIRMATION.
 * Shows: client name, dates, amount, and a countdown to when the request expires.
 * Actions: Accept or Reject (with optional reason).
 */

import { useState, useEffect } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { useRouter } from "@/i18n/navigation";
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, XCircle, Clock, ChevronDown } from 'lucide-react'
import { formatMoney } from '@/lib/currency'

interface OwnerConfirmBannerProps {
  bookingId: string
  bookingRef: string
  clientName: string
  startDate: string
  endDate: string
  totalAmount: number
  /** When the request expires unanswered (lib/booking/request-expiry.ts). */
  deadline: string
  /** The owner's answer window in hours, as the admin has set it. */
  windowHours: number
}

export function OwnerConfirmBanner({
  bookingId,
  bookingRef,
  clientName,
  startDate,
  endDate,
  totalAmount,
  deadline,
  windowHours,
}: OwnerConfirmBannerProps) {
  const t = useTranslations('trip')
  const tc = useTranslations('common')
  const locale = useLocale()
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Counts down to the real cutoff, the one the expiry job applies.
  const left = () => Math.max(0, Math.floor((new Date(deadline).getTime() - Date.now()) / 1000))
  const [secondsLeft, setSecondsLeft] = useState(left)
  useEffect(() => {
    const interval = setInterval(() => setSecondsLeft(left()), 1000)
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline])

  const hours = Math.floor(secondsLeft / 3600)
  const minutes = Math.floor((secondsLeft % 3600) / 60)
  const seconds = secondsLeft % 60
  const countdownStr = `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  const isUrgent = secondsLeft < 30 * 60 // under 30 minutes = red

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-RW', {
      weekday: 'short', day: 'numeric', month: 'short',
    })

  async function handleAccept() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/bookings/${bookingId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'accept' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      router.refresh()
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleReject() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/bookings/${bookingId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reject', rejectReason }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      router.refresh()
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <motion.div
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="mx-auto mb-5 max-w-6xl rounded-[1.25rem] border-2 border-accent bg-white"
    >
      <div className="px-5 py-4 space-y-3">
        {/* Header row */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <p className="font-bold text-ink">
              {t('newBookingRequest', { reference: bookingRef })}
            </p>
            <p className="text-sm text-ink-soft">
              {clientName} · {formatDate(startDate)} → {formatDate(endDate)} · {formatMoney(totalAmount)}
            </p>
          </div>

          {/* Countdown */}
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-mono text-sm font-bold
            ${isUrgent
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
          >
            <Clock size={13} />
            {countdownStr}
          </div>
        </div>

        <p className="text-xs text-ink-soft">
          {t('autoConfirmNote', { hours: windowHours })}
        </p>

        {/* Action buttons */}
        {!showRejectForm && (
          <div className="flex gap-3">
            <button
              onClick={handleAccept}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-brand text-white font-semibold hover:bg-brand-deep transition-colors disabled:opacity-60 text-sm"
            >
              <CheckCircle2 size={16} />
              {t('acceptBooking')}
            </button>
            <button
              onClick={() => setShowRejectForm(true)}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-red-200 text-red-600 font-semibold hover:bg-red-50 transition-colors disabled:opacity-60 text-sm"
            >
              <XCircle size={16} />
              {t('decline')}
            </button>
          </div>
        )}

        {/* Reject form */}
        <AnimatePresence>
          {showRejectForm && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden space-y-3"
            >
              <div>
                <label htmlFor="ownerconfirmbanner-field-1" className="block text-sm font-medium text-ink-muted mb-1.5">
                  {t('reasonForDeclining')}
                </label>
                <textarea id="ownerconfirmbanner-field-1"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder={t('declinePlaceholder')}
                  rows={2}
                  className="w-full px-3 py-2.5 rounded-xl border border-sand-dark text-sm text-ink resize-none focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400"
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={handleReject}
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors disabled:opacity-60 text-sm"
                >
                  {loading ? t('declining') : t('confirmDecline')}
                </button>
                <button
                  onClick={() => { setShowRejectForm(false); setError(null) }}
                  className="px-4 py-2.5 rounded-xl border border-sand-darker text-ink-soft text-sm hover:border-ink-soft transition-colors"
                >
                  {tc('cancel')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {error && (
          <p className="text-red-500 text-sm text-center">{error}</p>
        )}
      </div>
    </motion.div>
  )
}
