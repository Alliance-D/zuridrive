'use client'

/**
 * components/booking/PaymentStep.tsx
 *
 * Step 3: what is paid now and what is paid at pickup.
 *
 * Only ZuriDrive's booking fee is paid online, less any credit the renter
 * has. The rest of the rental and the deposit are paid to the owner at
 * pickup. While online payments are off the fee is not charged at all and the
 * renter just pays the owner. See lib/booking/fee.ts.
 *
 * Payment is NOT processed here — only collected.
 * The charge happens when the button in BookingWizard is clicked.
 */

import type { BookingFormUpdater } from './BookingWizard'
import { useTranslations } from 'next-intl'
import { getDepositCopy } from '@/lib/deposit-copy';
import { Smartphone, Landmark, Shield, Copy, Check } from 'lucide-react'
import { formatMoney } from '@/lib/currency'
import type { PricingBreakdown } from '@/lib/booking/pricing'
import { useState } from 'react'
import { PromoCodeField, type AppliedPromo } from './PromoCodeField'

interface PaymentStepProps {
  form: {
    paymentMethod: 'MTN_MOMO' | 'BANK_TRANSFER'
    momoPhone: string
  }
  pricing: PricingBreakdown | null
  errors: Record<string, string>
  onChange: BookingFormUpdater
  isLoggedIn: boolean
  /** ZuriDrive credit the renter can put toward the fee. */
  credit?: number
  carId: string
  promo: AppliedPromo | null
  onPromoChange: (promo: AppliedPromo | null) => void
  /** Hours the owner has to answer a request (admin setting). */
  confirmHours: number
}

// Bank account details — loaded from env in production
const BANK_DETAILS = {
  bankName: 'Bank of Kigali',
  accountName: 'ZuriDrive Ltd',
  accountNumber: '0001234567890',
  swiftCode: 'BKIGRWRW',
  reference: 'Your booking reference (shown after this step)',
}

export function PaymentStep({ form, pricing, errors, onChange, credit = 0, carId, promo, onPromoChange, confirmHours }: PaymentStepProps) {
  // Client component, so read the browser-side mirror.
  const depositCopy = getDepositCopy({ client: true });
  const t = useTranslations('booking')
  const td = useTranslations('deposit')
  const live = depositCopy.heldBy === 'platform'
  // A promo code comes off the fee first, then credit goes toward the rest.
  const promoOff = live && promo ? promo.discount : 0
  const creditUsed = pricing ? Math.min(credit, pricing.commissionAmount - promoOff) : 0
  const payNow = pricing ? pricing.commissionAmount - promoOff - creditUsed : 0
  const rentalAtPickup = pricing ? pricing.subtotalBeforeDeposit - pricing.commissionAmount : 0
  const [copied, setCopied] = useState<string | null>(null)

  function copyToClipboard(text: string, key: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key)
      setTimeout(() => setCopied(null), 2000)
    })
  }

  return (
    <div className="space-y-5">
      {/* Order summary */}
      {pricing && (
        <div className="bg-white rounded-[1.25rem] p-5 border border-sand-dark">
          <h2 className="text-lg font-semibold text-ink mb-4">{t("orderSummary")}</h2>
          <div className="space-y-2">
            <SummaryLine label={t("rental")} value={formatMoney(pricing.baseAmount)} />
            {pricing.driverSurchargeTotal > 0 && (
              <SummaryLine label={t("driverSurcharge")} value={formatMoney(pricing.driverSurchargeTotal)} />
            )}
            {pricing.deliveryFee > 0 && (
              <SummaryLine label={t("delivery")} value={formatMoney(pricing.deliveryFee)} />
            )}
            <div className="border-t border-sand-dark pt-2 mt-2">
              <SummaryLine label={t("tripPrice")} value={formatMoney(pricing.subtotalBeforeDeposit)} bold />
            </div>

            {/* Paid now */}
            <div className="rounded-xl bg-brand/5 border border-brand/15 px-3 py-2.5 mt-3 space-y-1.5">
              <SummaryLine
                label={t("bookingFeeLine", { rate: pricing.commissionRate })}
                value={formatMoney(pricing.commissionAmount)}
              />
              {promoOff > 0 && promo && (
                <SummaryLine label={t("promoLine", { code: promo.code })} value={`−${formatMoney(promoOff)}`} />
              )}
              {live && creditUsed > 0 && (
                <SummaryLine label={t("yourCredit")} value={`−${formatMoney(creditUsed)}`} />
              )}
              <div className="flex justify-between items-center pt-1">
                <span className="font-bold text-ink text-sm">{t("payNow")}</span>
                <span className="text-lg font-bold text-brand">
                  {live ? formatMoney(payNow) : t("notChargedYet")}
                </span>
              </div>
            </div>

            {live && pricing.commissionAmount > 0 && (
              <div className="pt-2">
                <PromoCodeField carId={carId} fee={pricing.commissionAmount} applied={promo} onChange={onPromoChange} />
              </div>
            )}

            {/* Paid at pickup */}
            <div className="rounded-xl bg-bone border border-sand-dark px-3 py-2.5 mt-2 space-y-1.5">
              <SummaryLine label={t("rentalToOwner")} value={formatMoney(rentalAtPickup)} />
              {pricing.depositEnabled && pricing.depositAmount > 0 && (
                <SummaryLine label={t("depositToOwner")} value={formatMoney(pricing.depositAmount)} />
              )}
              <div className="flex justify-between items-center pt-1">
                <span className="font-bold text-ink text-sm">{t("payOwnerAtPickup")}</span>
                <span className="text-lg font-bold text-ink">
                  {formatMoney(rentalAtPickup + (pricing.depositEnabled ? pricing.depositAmount : 0))}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/*
        Under direct settlement the platform collects nothing: the booking API
        writes the payment as CONFIRMED / DIRECT / 0 before this screen is even
        reached (see app/api/bookings/route.ts). Offering MoMo and Bank Transfer
        here, and asking for transfer proof afterwards, described a payment that
        never happens. What actually happens is that the renter pays the owner.
      */}
      {depositCopy.heldBy === 'owner' ? (
        <div className="bg-white rounded-[1.25rem] p-5 border border-sand-dark">
          <h2 className="text-lg font-semibold text-ink mb-2">{t("howYoullPay")}</h2>
          <p className="text-sm text-ink-soft leading-relaxed">
            {t("payDirect")}
          </p>
          <p className="mt-3 text-sm text-ink-soft leading-relaxed">
            {t("confirmSendsRequest", { hours: confirmHours })}
          </p>
          {pricing && (
            <div className="mt-4 rounded-xl bg-bone border border-sand-dark p-3">
              <p className="text-xs text-ink-soft">{t("agreeAtHandover")}</p>
              <p className="text-sm font-semibold text-ink mt-0.5">
                {formatMoney(rentalAtPickup)} {t("rentalSuffix")}
                {pricing.depositAmount > 0 && (
                  <>{" "}{t("plusRefundable", { amount: formatMoney(pricing.depositAmount) })}</>
                )}
              </p>
            </div>
          )}
        </div>
      ) : payNow === 0 ? (
        <div className="bg-white rounded-[1.25rem] p-5 border border-sand-dark">
          <p className="text-sm text-ink-soft leading-relaxed">{t("creditCoversFee")}</p>
        </div>
      ) : (
      <div className="bg-white rounded-[1.25rem] p-5 border border-sand-dark">
        <h2 className="text-lg font-semibold text-ink mb-1">{t("payFeeWith")}</h2>
        <p className="text-xs text-ink-soft mb-4">{t("feeNeverRefundedCash")}</p>

        <div className="grid grid-cols-2 gap-3 mb-5">
          {(
            [
              { id: 'MTN_MOMO', label: t('momo'), icon: Smartphone, desc: t('momoHint') },
              { id: 'BANK_TRANSFER', label: t('bankTransfer'), icon: Landmark, desc: t('bankHint') },
            ] as const
          ).map((method) => {
            const Icon = method.icon
            const isSelected = form.paymentMethod === method.id
            return (
              <button
                key={method.id}
                onClick={() => onChange('paymentMethod', method.id)}
                className={`
                  flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all
                  ${isSelected
                    ? 'border-brand bg-brand/5'
                    : 'border-sand-dark hover:border-sand-darker'
                  }
                `}
              >
                <Icon size={22} className={isSelected ? 'text-brand' : 'text-ink-soft'} />
                <span className={`text-sm font-semibold ${isSelected ? 'text-brand' : 'text-ink-muted'}`}>
                  {method.label}
                </span>
                <span className="text-xs text-ink-soft">{method.desc}</span>
              </button>
            )
          })}
        </div>

        {/* MTN MoMo details */}
        {form.paymentMethod === 'MTN_MOMO' && (
          <div className="space-y-3">
            <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-3">
              <p className="text-xs text-yellow-800 font-medium">{t("howItWorks")}</p>
              <p className="text-xs text-yellow-700 mt-1">
                {t("momoHowItWorks")}
              </p>
            </div>

            <div>
              <label htmlFor="paymentstep-field-1" className="block text-sm font-medium text-ink-muted mb-1.5">
                {t("momoNumber")}
              </label>
              <div className="relative">
                <Smartphone
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
                />
                <input id="paymentstep-field-1"
                  type="tel"
                  value={form.momoPhone}
                  onChange={(e) => onChange('momoPhone', e.target.value)}
                  placeholder={t("momoPlaceholder")}
                  className={`
                    w-full pl-10 pr-3 py-3 rounded-xl border text-ink text-sm
                    focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand
                    ${errors.momoPhone ? 'border-red-300 bg-red-50' : 'border-sand-dark bg-white'}
                    transition-all
                  `}
                />
              </div>
              {errors.momoPhone && <p className="text-red-500 text-xs mt-1">{errors.momoPhone}</p>}
              <p className="text-xs text-ink-soft mt-1">
                {t("momoDifferent")}
              </p>
            </div>
          </div>
        )}

        {/* Bank transfer details */}
        {form.paymentMethod === 'BANK_TRANSFER' && (
          <div className="space-y-3">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
              <p className="text-xs text-blue-800 font-medium">{t("howItWorks")}</p>
              <p className="text-xs text-blue-700 mt-1">
                {t("bankHowItWorks")}
              </p>
            </div>

            <div className="space-y-2">
              {[
                { label: t('bankLabel'), value: BANK_DETAILS.bankName },
                { label: t('accountName'), value: BANK_DETAILS.accountName },
                { label: t('accountNumber'), value: BANK_DETAILS.accountNumber, copyable: true },
                { label: t('swift'), value: BANK_DETAILS.swiftCode, copyable: true },
                { label: t('reference'), value: t('useBookingReference'), note: true },
              ].map((item) => (
                <div key={item.label} className="flex justify-between items-center py-2 border-b border-sand-dark last:border-0">
                  <span className="text-xs text-ink-soft">{item.label}</span>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-medium ${item.note ? 'text-accent italic text-xs' : 'text-ink'}`}>
                      {item.value}
                    </span>
                    {item.copyable && (
                      <button
                        onClick={() => copyToClipboard(item.value, item.label)}
                        className="text-ink-soft hover:text-brand transition-colors"
                      >
                        {copied === item.label ? (
                          <Check size={13} className="text-brand" />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Security note */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-bone rounded-xl border border-sand-dark">
        <Shield size={15} className="text-brand mt-0.5 flex-shrink-0" />
        <p className="text-xs text-ink-soft leading-relaxed">
          {live ? t('feeCreditRule', { hours: confirmHours }) : t('ownerConfirmsThenSettle')}{' '}
          {pricing && pricing.depositAmount > 0
            ? `${t('depositPrefix', { amount: formatMoney(pricing.depositAmount) })} ${td('explainOwner')}`
            : ''}
        </p>
      </div>
    </div>
  )
}

function SummaryLine({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex justify-between items-center">
      <span className={`text-sm ${bold ? 'font-semibold text-ink' : 'text-ink-soft'}`}>{label}</span>
      <span className={`text-sm ${bold ? 'font-semibold text-ink' : 'text-ink'}`}>{value}</span>
    </div>
  )
}
