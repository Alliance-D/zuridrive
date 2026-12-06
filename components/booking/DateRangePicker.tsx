'use client'

/**
 * components/booking/DateRangePicker.tsx
 *
 * The renter's trip calendar. Tap a pickup day, then a return day.
 *
 * Days the car can't be rented are greyed out before anyone taps them: days
 * that are booked or blocked (shown only as "not available", never which),
 * weekdays the owner doesn't rent, and days inside the owner's notice. Once a
 * pickup day is chosen, return days past the next unavailable day are muted
 * too, and tapping one says why. The booking endpoint checks all of this
 * again; this is so the renter doesn't have to find out by trial and error.
 *
 * Days are Kigali calendar days. Pickup and return are booked at noon, so a
 * trip is a whole number of days and its last day is the return day.
 */

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { WEEK_ORDER, addDays, dayKey, dayNoon, isOpenWeekday, weekdayOfKey } from '@/lib/booking/weekdays'
import { noticeMet } from '@/lib/booking/notice'
import { useDayNames } from '@/lib/booking/use-day-names'

interface DateRangePickerProps {
  startDate: Date | null
  endDate: Date | null
  onChange: (start: Date | null, end: Date | null) => void
  /** Day keys the car is booked or blocked on. */
  unavailable: Set<string>
  /** Open weekdays bitmask, bit 0 = Sunday. */
  openWeekdays: number
  noticeHours: number
  minBookingDays: number
  loading?: boolean
}

/** Whole days between two day keys. */
function daysBetween(a: string, b: string): number {
  return Math.round((dayNoon(b).getTime() - dayNoon(a).getTime()) / 86_400_000)
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  unavailable,
  openWeekdays,
  noticeHours,
  minBookingDays,
  loading = false,
}: DateRangePickerProps) {
  const t = useTranslations('booking')
  const tc = useTranslations('calendar')
  const names = useDayNames()
  const today = dayKey(new Date())
  const start = startDate ? dayKey(startDate) : null
  const end = endDate ? dayKey(endDate) : null
  const [month, setMonth] = useState((start ?? today).slice(0, 7))
  const [message, setMessage] = useState<string | null>(null)

  /** A day the car can be out on at all. */
  const isOpen = (k: string) => !unavailable.has(k) && isOpenWeekday(openWeekdays, weekdayOfKey(k))
  /** A day the renter can pick the car up on. */
  const canPickUp = (k: string) => {
    const noon = dayNoon(k)
    return isOpen(k) && noon.getTime() > Date.now() && noticeMet(noon, noticeHours)
  }

  // While choosing a return day: the last day the trip can run to before it
  // hits a day the car isn't available. Searched a year ahead at most.
  const choosingReturn = Boolean(start && !end)
  const firstBadAfterStart = useMemo(() => {
    if (!start || end) return null
    for (let i = 1; i <= 366; i++) {
      const k = addDays(start, i)
      if (!isOpen(k)) return k
    }
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end, unavailable, openWeekdays])

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const lead = (new Date(Date.UTC(y, m - 1, 1, 12)).getUTCDay() + 6) % 7 // Monday-first
  const keys = Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
  const shift = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7))
  const canGoBack = month > today.slice(0, 7)

  function pick(k: string) {
    setMessage(null)
    // Starting over: no pickup yet, or a full trip already chosen.
    if (!start || end) {
      if (canPickUp(k)) onChange(dayNoon(k), null)
      return
    }
    if (k === start) {
      onChange(null, null)
      return
    }
    if (k < start) {
      if (canPickUp(k)) onChange(dayNoon(k), null)
      return
    }
    if (firstBadAfterStart && k >= firstBadAfterStart) {
      setMessage(t('calBlockedInRange', { date: names.date(firstBadAfterStart, 'long') }))
      return
    }
    if (daysBetween(start, k) < minBookingDays) {
      setMessage(t('calTooShort', { count: minBookingDays }))
      return
    }
    onChange(dayNoon(start), dayNoon(k))
  }

  const tripDays = start && end ? daysBetween(start, end) : null

  return (
    <div className="space-y-4">
      {/* What's chosen so far */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: t('pickupDate'), value: start, active: !start || Boolean(end) },
          { label: t('returnDate'), value: end, active: choosingReturn },
        ].map((f) => (
          <div
            key={f.label}
            className={`rounded-xl border-2 px-3 py-2.5 ${f.active && !f.value ? 'border-brand' : 'border-sand-dark'}`}
          >
            <p className="text-xs font-medium text-ink-soft">{f.label}</p>
            <p className={`mt-0.5 flex items-center gap-1.5 text-sm font-semibold ${f.value ? 'text-ink' : 'text-ink-soft'}`}>
              <CalendarDays size={14} className="shrink-0 text-ink-soft" aria-hidden />
              {f.value ? names.date(f.value) : t('calNotChosen')}
            </p>
          </div>
        ))}
      </div>

      <div className="flex min-h-5 items-center justify-between gap-3 text-sm" aria-live="polite">
        {tripDays ? (
          <span className="font-medium text-brand">{t('daysSelected', { count: tripDays })}</span>
        ) : (
          <span className="text-ink-soft">{choosingReturn ? t('calTapReturn') : t('calTapPickup')}</span>
        )}
        {start && (
          <button
            type="button"
            onClick={() => { setMessage(null); onChange(null, null) }}
            className="shrink-0 font-semibold text-ink-soft underline-offset-2 hover:text-ink hover:underline"
          >
            {t('calClear')}
          </button>
        )}
      </div>

      {/* Month */}
      <div className="rounded-xl border border-sand-dark p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-bold text-ink">{names.monthYear(m - 1, y)}</p>
          <div className="flex items-center gap-1.5">
            {loading && <Loader2 className="h-4 w-4 animate-spin text-ink-soft" aria-label={t('calLoading')} />}
            <button type="button" onClick={() => shift(-1)} disabled={!canGoBack} aria-label={tc('previousMonth')} className="btn btn-secondary btn-sm disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" onClick={() => shift(1)} aria-label={tc('nextMonth')} className="btn btn-secondary btn-sm">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {WEEK_ORDER.map((d) => (
            <div key={d} className="pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
              {names.weekday(d, 'short')}
            </div>
          ))}
          {Array.from({ length: lead }, (_, i) => <div key={`lead-${i}`} />)}
          {keys.map((k) => {
            const n = Number(k.slice(8))
            const past = k < today
            const notAvailable = !past && !isOpen(k)
            const isStart = k === start
            const isEnd = k === end
            const inTrip = Boolean(start && end && k > start && k < end)
            // Blocked for this tap: can't be picked up on, and isn't a
            // possible return day either.
            const asReturn = choosingReturn && start !== null && k > start
            const disabled = past || notAvailable || (!asReturn && !isStart && !canPickUp(k))
            // Return days past the next unavailable day: muted, but tapping
            // explains why.
            const pastReach = asReturn && firstBadAfterStart !== null && k > firstBadAfterStart && !notAvailable

            let cls = 'border-transparent text-ink hover:border-brand'
            if (isStart || isEnd) cls = 'border-brand bg-brand text-white'
            else if (inTrip) cls = 'border-transparent bg-brand-wash text-brand'
            else if (notAvailable) cls = 'border-transparent bg-sand/60 text-ink-soft/50 line-through'
            else if (disabled || pastReach) cls = 'border-transparent text-ink-soft/40'

            return (
              <button
                key={k}
                type="button"
                disabled={disabled}
                onClick={() => pick(k)}
                aria-pressed={isStart || isEnd}
                aria-label={notAvailable ? t('calDayUnavailable', { date: names.date(k, 'long') }) : names.date(k, 'long')}
                className={`flex h-10 items-center justify-center rounded-lg border-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:hover:border-transparent sm:h-11 ${cls}`}
              >
                {n}
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-brand" aria-hidden />
            {t('calLegendTrip')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-sand/60 ring-1 ring-sand-dark" aria-hidden />
            <span className="line-through">{t('calLegendUnavailable')}</span>
          </span>
        </div>
      </div>

      {message && <p className="text-sm font-medium text-danger" role="alert">{message}</p>}

      {minBookingDays > 1 && (
        <p className="text-xs text-ink-soft">{t('minBookingDays', { count: minBookingDays })}</p>
      )}
    </div>
  )
}
