'use client'

/**
 * components/booking/ClientInfoForm.tsx
 *
 * Step 2: Client identity verification form.
 * - Logged in: fields pre-filled, just review
 * - Guest: full form with license photo upload
 *
 * Progressive field reveal — grouped by section.
 */

import type { BookingFormUpdater } from './BookingWizard'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { useId, useState } from 'react'
import { Upload, Check, User, Phone, Mail, FileText, CreditCard } from 'lucide-react'
import { hasContactDetails } from '@/lib/contact-detection'

interface ClientInfoFormProps {
  form: {
    clientName: string
    clientPhone: string
    clientEmail: string
    licenceAttested: boolean
    termsAccepted: boolean
    agreementAccepted: boolean
    renterNote: string
  }
  errors: Record<string, string>
  isLoggedIn: boolean
  onChange: BookingFormUpdater
  /** Set when the owner uses a rental agreement: opens it to read. */
  onOpenAgreement?: () => void
}

export function ClientInfoForm({ form, errors, isLoggedIn, onChange, onOpenAgreement }: ClientInfoFormProps) {
  const t = useTranslations('booking')
  const tAgreement = useTranslations('agreement.ui')
  const [uploading, setUploading] = useState(false)

  // Checked as they type so the hint appears while it is still useful, rather
  // than after the booking is made.
  const showsContact = hasContactDetails(form.renterNote)


  return (
    <div className="space-y-5">
      {/* Personal info */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-ink-soft uppercase tracking-wider">{t("personalInfo")}</h3>

        <FormField
          label={t("fullName")}
          icon={User}
          value={form.clientName}
          onChange={(v) => onChange('clientName', v)}
          placeholder={t('phNationalId')}
          error={errors.clientName}
          locked={isLoggedIn && !!form.clientName}
        />

        <FormField
          label={t("phoneNumber")}
          icon={Phone}
          value={form.clientPhone}
          onChange={(v) => onChange('clientPhone', v)}
          placeholder={t('phPhone')}
          type="tel"
          error={errors.clientPhone}
          locked={isLoggedIn && !!form.clientPhone}
        />

        <FormField
          label={t("emailOptional")}
          icon={Mail}
          value={form.clientEmail}
          onChange={(v) => onChange('clientEmail', v)}
          placeholder={t('phEmail')}
          type="email"
          error={errors.clientEmail}
        />
      </div>

      {/* Identity check — ZuriDrive stores no ID documents. The owner checks
          them in person at handover, which is stronger evidence and holds none
          of the liability of storing scans of people's identity papers. */}
      <div className="space-y-3 pt-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-ink-soft">
          {t("beforeYouCollect")}
        </h3>

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
            form.licenceAttested
              ? "border-brand bg-brand-wash"
              : errors.licenceAttested
                ? "border-danger-soft bg-danger-tint"
                : "border-sand-dark hover:border-brand/50"
          }`}
        >
          <input
            type="checkbox"
            checked={form.licenceAttested}
            onChange={(e) => onChange("licenceAttested", e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#1B4332]"
          />
          <span className="text-sm text-ink-muted">
            {t("licenceAttest")}
            <span className="mt-1 block text-xs text-ink-soft">
              {t("licenceNote")}
            </span>
          </span>
        </label>

        {errors.licenceAttested && (
          <p className="text-xs text-danger">{errors.licenceAttested}</p>
        )}

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
            form.termsAccepted
              ? "border-brand bg-brand-wash"
              : errors.termsAccepted
                ? "border-danger-soft bg-danger-tint"
                : "border-sand-dark hover:border-brand/50"
          }`}
        >
          <input
            type="checkbox"
            checked={form.termsAccepted}
            onChange={(e) => onChange("termsAccepted", e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#1B4332]"
          />
          <span className="text-sm text-ink-muted">
            {t.rich("termsAttest", {
              terms: (chunks) => (
                <Link href="/terms" target="_blank" className="font-semibold text-brand underline">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privacy" target="_blank" className="font-semibold text-brand underline">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>

        {errors.termsAccepted && (
          <p className="text-xs text-danger">{errors.termsAccepted}</p>
        )}

        {onOpenAgreement && (
          <>
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                form.agreementAccepted
                  ? "border-brand bg-brand-wash"
                  : errors.agreementAccepted
                    ? "border-danger-soft bg-danger-tint"
                    : "border-sand-dark hover:border-brand/50"
              }`}
            >
              <input
                type="checkbox"
                checked={form.agreementAccepted}
                onChange={(e) => onChange("agreementAccepted", e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1B4332]"
              />
              <span className="text-sm text-ink-muted">
                {tAgreement.rich("accept", {
                  link: (chunks) => (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        onOpenAgreement()
                      }}
                      className="font-semibold text-brand underline"
                    >
                      {chunks}
                    </button>
                  ),
                })}
              </span>
            </label>
            {errors.agreementAccepted && (
              <p className="text-xs text-danger">{errors.agreementAccepted}</p>
            )}
          </>
        )}
      </div>

      {/* Anything the owner should know before handover ────────────────────
          A flight number, a late arrival, a child seat. Without somewhere to
          put this, people improvise — usually by writing a phone number into
          a field that was not meant for one. */}
      <div className="space-y-3 pt-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-ink-soft">
          {t("noteHeading")}
        </h3>

        <label htmlFor="renterNote" className="block text-sm text-ink-muted">
          {t("noteLabel")}
        </label>
        <textarea
          id="renterNote"
          value={form.renterNote}
          onChange={(e) => onChange("renterNote", e.target.value.slice(0, 500))}
          rows={3}
          placeholder={t("notePlaceholder")}
          className="w-full rounded-xl border border-sand-dark p-3 text-sm focus:border-brand focus:outline-none"
        />

        <div className="flex items-start justify-between gap-3">
          <p className="text-xs text-ink-soft">{t("noteHelp")}</p>
          <span className="shrink-0 text-xs text-ink-soft">
            {form.renterNote.length}/500
          </span>
        </div>

        {/* Said once, quietly, and only when it applies. The owner is given
            the renter's number automatically, so this is genuinely useful
            information rather than a warning — and nothing is blocked. */}
        {showsContact && (
          <p className="rounded-lg bg-bone p-3 text-xs text-ink-soft">
            {t("noteContactHint")}
          </p>
        )}
      </div>

      {/* Guest account creation notice */}
      {!isLoggedIn && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
          <p className="text-sm text-blue-800 font-medium">{t('accountAutoTitle')}</p>
          <p className="text-xs text-blue-600 mt-0.5">
            {t('accountAutoBody')}
          </p>
        </div>
      )}
    </div>
  )
}

// ─── Reusable form field ──────────────────────────────────────────────────────

interface FormFieldProps {
  label: string
  icon: React.ElementType
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  error?: string
  locked?: boolean
}

function FormField({ label, icon: Icon, value, onChange, placeholder, type = 'text', error, locked }: FormFieldProps) {
  // Several of these render on one form, so the id has to be unique per use.
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink-muted mb-1.5">{label}</label>
      <div className="relative">
        <Icon
          size={15}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft pointer-events-none"
        />
        <input id={id}
          type={type}
          value={value}
          onChange={(e) => !locked && onChange(e.target.value)}
          placeholder={placeholder}
          readOnly={locked}
          className={`
            w-full pl-10 pr-3 py-3 rounded-xl border text-ink text-sm transition-all
            focus:outline-none focus:ring-2
            ${error
              ? 'border-red-300 focus:ring-red-200 bg-red-50'
              : 'border-sand-dark focus:ring-brand/20 focus:border-brand bg-white'
            }
            ${locked ? 'bg-bone text-ink-soft cursor-default' : ''}
          `}
        />
        {locked && (
          <Check size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-brand" />
        )}
      </div>
      {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
    </div>
  )
}
