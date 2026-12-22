'use client'

/**
 * components/auth/PhoneNumberEditor.tsx
 *
 * The account's phone number on a profile page: shown, changed, and confirmed.
 * A new number is checked as free, then (once SMS is set up) only replaces the
 * old one when a code sent to it comes back. That catches typos, and stops
 * anyone putting down a number that isn't theirs. See POST /api/me/phone.
 */

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertCircle, Edit2 } from 'lucide-react'
import { useRouter } from '@/i18n/navigation'
import { PhoneCodeStep } from '@/components/auth/PhoneCodeStep'

interface Props {
  phone: string
  /** SMS is set up and this number has not been confirmed with a code yet. */
  unconfirmed?: boolean
  inputClassName: string
  inputId?: string
  onChanged?: (phone: string) => void
}

export function PhoneNumberEditor({
  phone,
  unconfirmed: initiallyUnconfirmed = false,
  inputClassName,
  inputId,
  onChanged,
}: Props) {
  const t = useTranslations('phoneCode')
  const router = useRouter()
  const [current, setCurrent] = useState(phone)
  const [unconfirmed, setUnconfirmed] = useState(initiallyUnconfirmed)
  // Confirming the number already on the account.
  const [confirmingOwn, setConfirmingOwn] = useState(false)
  // Changing it: typed in, then confirmed with a code sent to it.
  const [changing, setChanging] = useState(false)
  const [newPhone, setNewPhone] = useState('')
  const [codeFor, setCodeFor] = useState<string | null>(null)
  const [error, setError] = useState('')

  function startCode() {
    if (!/^(\+?250|0)7[0-9]{8}$/.test(newPhone.replace(/\s/g, ''))) {
      setError(t('invalidPhone'))
      return
    }
    setError('')
    setCodeFor(newPhone.trim())
  }

  function closeChange() {
    setChanging(false)
    setCodeFor(null)
    setNewPhone('')
    setError('')
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          id={inputId}
          type="tel"
          value={current}
          readOnly
          disabled
          className={`${inputClassName} flex-1`}
        />
        <button
          type="button"
          onClick={() => {
            setChanging(true)
            setConfirmingOwn(false)
            setCodeFor(null)
            setError('')
          }}
          className="flex items-center gap-1.5 rounded-xl border border-sand-dark px-3 text-sm font-medium text-brand hover:border-brand hover:bg-sand transition-colors"
        >
          <Edit2 className="h-3.5 w-3.5" /> {t('change')}
        </button>
      </div>

      {unconfirmed && !changing && (
        <div className="mt-3 space-y-3 rounded-xl border border-sand-dark bg-bone p-4">
          <p className="text-xs font-medium text-ink-muted">{t('notConfirmed')}</p>
          {confirmingOwn ? (
            <PhoneCodeStep
              onDone={() => {
                setConfirmingOwn(false)
                setUnconfirmed(false)
                router.refresh()
              }}
              onCancel={() => setConfirmingOwn(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingOwn(true)}
              className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-light transition-colors"
            >
              {t('confirmMyNumber')}
            </button>
          )}
        </div>
      )}

      {changing && (
        <div className="mt-3 space-y-3 rounded-xl border border-sand-dark bg-bone p-4">
          {codeFor === null ? (
            <>
              <p className="text-xs font-medium text-ink-muted">{t('enterNewPhone')}</p>
              <div className="flex gap-2">
                <input
                  type="tel"
                  aria-label={t('newPhone')}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      startCode()
                    }
                  }}
                  placeholder="078 123 4567"
                  className={`${inputClassName} flex-1`}
                />
                <button
                  type="button"
                  onClick={startCode}
                  className="flex items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-light transition-colors"
                >
                  {t('continue')}
                </button>
              </div>
              {error && (
                <p className="flex items-center gap-1 text-xs text-red-600">
                  <AlertCircle className="h-3 w-3" /> {error}
                </p>
              )}
              <button
                type="button"
                onClick={closeChange}
                className="text-xs text-ink-faint hover:text-ink-muted"
              >
                {t('cancel')}
              </button>
            </>
          ) : (
            <PhoneCodeStep
              newPhone={codeFor}
              onDone={(r) => {
                if (r.phone) {
                  setCurrent(r.phone)
                  onChanged?.(r.phone)
                }
                // With a code, the new number is confirmed. Without SMS
                // nothing can be confirmed, and nothing is asked.
                setUnconfirmed(false)
                closeChange()
                router.refresh()
              }}
              onCancel={() => setCodeFor(null)}
              onSendError={(message) => {
                setCodeFor(null)
                setError(message)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
