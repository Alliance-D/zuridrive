'use client'

/**
 * components/auth/PhoneCodeStep.tsx
 *
 * Confirming a phone number with a code, for a signed-in account: right after
 * sign-up, before a first booking, or when switching to a new number. Texts
 * the code on mount (POST /api/me/phone) and calls onDone once it comes back.
 * Without an SMS provider the server answers at once that nothing is needed,
 * and onDone runs straight away.
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ROUTES } from '@/lib/routes'

interface Props {
  /** A new number to switch to. Left out, the account's own number is confirmed. */
  newPhone?: string
  onDone: (result: { phone?: string; changed?: boolean }) => void
  onCancel?: () => void
  /**
   * The code could not be sent (number taken, invalid, too many tries). When
   * given, the caller shows the message where the number was typed, since
   * trying the same number again would fail the same way.
   */
  onSendError?: (message: string) => void
}

export function PhoneCodeStep({ newPhone, onDone, onCancel, onSendError }: Props) {
  const t = useTranslations('phoneCode')
  /** The server's message in the reader's language when it sends a known code. */
  const tErr = useTranslations('phoneCodeErrors')
  function serverError(data: { code?: string; params?: Record<string, number>; error?: string }, fallback: string) {
    if (data.code && tErr.has(data.code)) return tErr(data.code, data.params ?? {})
    return data.error ?? fallback
  }
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [devOtp, setDevOtp] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  async function send() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(ROUTES.api.phone, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', ...(newPhone && { phone: newPhone }) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const message = serverError(data, t('sendFailed'))
        if (onSendError) onSendError(message)
        else setError(message)
        return
      }
      if (data.alreadyVerified || (data.changed && !data.codeSent)) {
        onDone({ phone: data.phone, changed: data.changed })
        return
      }
      setSentTo(data.phone ?? newPhone ?? '')
      setDevOtp(data.devOtp ?? null)
    } catch {
      setError(t('sendFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function verify() {
    if (!/^\d{6}$/.test(code)) {
      setError(t('sixDigits'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(ROUTES.api.phone, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', code }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(serverError(data, t('verifyFailed')))
        return
      }
      onDone({ phone: data.phone, changed: data.changed })
    } catch {
      setError(t('verifyFailed'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    // Once, even when React mounts twice in development.
    if (started.current) return
    started.current = true
    void send()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="rounded-xl border border-sand-dark bg-white px-4 py-4">
      {sentTo === null ? (
        busy ? (
          <p className="text-sm text-ink-soft">{t('sending')}</p>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={send}>
            {t('tryAgain')}
          </button>
        )
      ) : (
        <>
          <label htmlFor="phone-code" className="block text-sm font-medium text-ink">
            {t('label', { phone: sentTo })}
          </label>
          {devOtp && <p className="mt-1 text-xs text-ink-soft">Dev code: {devOtp}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              id="phone-code"
              className="input w-40 tracking-widest"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void verify()
                }
              }}
            />
            <button type="button" className="btn btn-primary" disabled={busy} onClick={verify}>
              {t('confirm')}
            </button>
            <button
              type="button"
              className="text-sm text-ink-soft underline"
              disabled={busy}
              onClick={send}
            >
              {t('resend')}
            </button>
          </div>
        </>
      )}
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {onCancel && (
        <button
          type="button"
          className="mt-3 text-sm text-ink-soft underline"
          disabled={busy}
          onClick={onCancel}
        >
          {t('cancel')}
        </button>
      )}
    </div>
  )
}
