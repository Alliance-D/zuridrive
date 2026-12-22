/**
 * app/api/bookings/route.ts
 *
 * POST /api/bookings — Create a new booking.
 *
 * Flow:
 * 1. Validate input
 * 2. Check car exists and is LIVE
 * 3. Check availability (no conflicts)
 * 4. Calculate price server-side (never trust client-side totals)
 * 5. Create or find User (guest auto-account creation)
 * 6. Create the Booking, apply any credit, and record the booking-fee payment
 * 7. Return the booking reference and what is due now and at pickup
 *
 * Financial integrity rules:
 * - ZuriDrive collects only the booking fee; the deposit goes to the owner
 * - Commission calculated but stored — never recalculated later
 * - All records immutable after creation
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { checkCarAvailability } from '@/lib/booking/availability'
import { calculateBookingPrice, calcDurationDays, rentalTypeForDays } from '@/lib/booking/pricing'
import { getCommissionRateForOwner } from '@/lib/subscriptions/limits'
import { paymentsEnabled } from '@/lib/payments'
import { activeOwnerTerms, agreementFacts, pickupPlace, saveBookingAgreement } from '@/lib/agreement'
import { applyCredit } from '@/lib/booking/fee'
import { redeemPromoCode, PromoRefusedError } from '@/lib/promo'
import { sendSms } from '@/lib/sms'
import { localeFromRequest } from '@/lib/locale-cookie'
import { formatMoney } from '@/lib/currency'
import { hasContactDetails } from '@/lib/contact-detection'
import { TERMS_VERSION } from '@/lib/legal'
import { normalizeRwandaPhone } from '@/lib/phone'
import { getPhoneVerification } from '@/lib/phone-verification'
import { clientIp, rateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { hoursToMs, requestWindowHours } from '@/lib/booking/request-expiry'
import { NotificationType } from '@prisma/client'
import { z } from 'zod'

// --- Input validation schema ---
// Enum values mirror the Prisma enums exactly — do not introduce short aliases.
/** English fallback; the booking form shows its own translated text. */
const PROMO_REFUSAL_MESSAGE: Record<PromoRefusedError['reason'], string> = {
  unknown: "That promo code doesn't exist.",
  notStarted: "That promo code can't be used yet.",
  expired: 'That promo code has ended.',
  usedUp: 'That promo code has been used up.',
  alreadyUsed: "You've already used that promo code.",
  firstBookingOnly: 'That promo code is for a first booking only.',
  currency: "That promo code can't be used on this car.",
  budget: "That promo code isn't available right now. Please try again next month.",
  noFee: 'There is no booking fee to take it off.',
}

const CreateBookingSchema = z.object({
  carId: z.string().cuid(),
  // Ignored: the rate follows the number of days (lib/booking/pricing).
  rentalType: z.enum(['PER_DAY', 'PER_WEEK', 'PER_MONTH']).optional(),
  tripScope: z.enum(['IN_CITY', 'OUTSIDE_CITY']).nullable(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  withDriver: z.boolean(),
  pickupLocationId: z.string().optional(),         // Platform or Owner location ID
  customLocationText: z.string().max(500).optional(), // Tier 3 free text
  customLocationLat: z.number().optional(),
  customLocationLng: z.number().optional(),
  // Ignored: the fee is read from the chosen pickup point below. Taking it
  // from the browser let a renter send 0 and skip the owner's delivery fee.
  deliveryFee: z.number().int().min(0).optional(),

  // Client info (required if guest, pre-filled if logged in)
  clientName: z.string().min(2).max(100),
  clientPhone: z.string().min(10).max(15),
  clientEmail: z.string().email().optional(),
  /**
   * The renter confirms they hold a valid licence and will show it, with ID,
   * before taking the car. Required - a booking cannot be made without it.
   * We store that they confirmed, never the documents themselves.
   */
  licenceAttested: z.literal(true, {
    errorMap: () => ({
      message:
        'Please confirm you hold a valid driving licence and will present it at handover.',
    }),
  }),

  /**
   * Agreement to the terms in force today. Recorded on the booking itself, so
   * a later dispute is judged by the rules the renter actually saw.
   */
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Please agree to the terms and privacy policy.' }),
  }),

  /**
   * Acceptance of the owner's rental agreement, when the owner uses one
   * (lib/agreement.ts). Checked against the owner below, not trusted.
   */
  acceptAgreement: z.boolean().optional(),

  paymentMethod: z.enum(['MTN_MOMO', 'BANK_TRANSFER', 'DIRECT']),

  /**
   * Anything the renter wants the owner to know before handover: a flight
   * number, a late arrival, a child seat. Optional, and capped — this is
   * context for one handover, not a message thread.
   */
  renterNote: z.string().max(500).optional(),
  /** Promo code for the booking fee. Ignored while the fee isn't collected. */
  promoCode: z.string().trim().max(40).optional(),
})

/** Booking requests allowed per account (or, for guests, per address) per hour. */
const REQUESTS_PER_HOUR = 10
/** Requests one account may have waiting on owners at once. */
const MAX_OPEN_REQUESTS = 3

export async function POST(req: NextRequest) {
  try {
    // Every request blocks a car's dates until the owner answers it, so
    // sending them in bulk is a way to empty the site's calendar. Counted
    // before anything else is read.
    const session = await getServerSession(authOptions)
    const limit = await rateLimit(
      session?.user?.id ? `booking:user:${session.user.id}` : `booking:ip:${clientIp(req)}`,
      REQUESTS_PER_HOUR,
      60 * 60 * 1000,
      { failClosed: true },
    )
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many booking requests. Please wait a while and try again.', code: 'RATE_LIMITED' },
        { status: 429, headers: rateLimitHeaders(limit) },
      )
    }

    const body = await req.json()
    const parsed = CreateBookingSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Please check your booking details and try again.',
          code: 'INVALID_DETAILS',
          fields: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      )
    }

    const data = parsed.data
    const startDate = new Date(data.startDate)
    const endDate = new Date(data.endDate)

    // Validate dates make sense
    if (endDate <= startDate) {
      return NextResponse.json(
        { error: 'Your return date must be after your pickup date.', code: 'RETURN_BEFORE_PICKUP' },
        { status: 400 },
      )
    }

    // Trips under 30 days are priced by where they go; 30+ days use the flat
    // monthly rate, so the scope is dropped there.
    if (
      rentalTypeForDays(calcDurationDays(startDate, endDate)) !== 'PER_MONTH' &&
      !data.tripScope
    ) {
      return NextResponse.json(
        { error: 'Please select whether your trip is in-city or outside city.', code: 'TRIP_SCOPE_REQUIRED' },
        { status: 400 },
      )
    }

    // --- Load car with all pricing data ---
    const car = await db.car.findUnique({
      where: { id: data.carId },
      include: {
        pricing: true,
        fuelPolicy: true,
        country: { select: { code: true, currency: true } },
        owner: {
          include: { user: { select: { id: true, phone: true, name: true } } },
        },
      },
    })

    if (!car) {
      return NextResponse.json({ error: 'This car is no longer available.', code: 'CAR_UNAVAILABLE' }, { status: 404 })
    }

    if (car.status !== 'LIVE') {
      return NextResponse.json(
        { error: 'This car is not currently available for booking.', code: 'CAR_UNAVAILABLE' },
        { status: 400 },
      )
    }

    if (!car.pricing) {
      return NextResponse.json(
        { error: 'This car has no pricing set up yet. Please try another car.', code: 'NO_PRICING' },
        { status: 400 },
      )
    }

    // Validate driver option
    if (data.withDriver && !car.pricing.driverEnabled) {
      return NextResponse.json(
        { error: 'This car does not offer a driver option.', code: 'NO_DRIVER' },
        { status: 400 },
      )
    }

    // --- Rental agreement ---
    // When the owner uses one, the renter must have accepted it. What they
    // accepted is kept with the booking, below.
    const agreementTerms = await activeOwnerTerms(car.ownerId)
    if (agreementTerms && data.acceptAgreement !== true) {
      return NextResponse.json(
        { error: "Please read and accept the owner's rental agreement.", code: 'AGREEMENT_REQUIRED' },
        { status: 400 },
      )
    }

    // --- Availability check ---
    const availability = await checkCarAvailability(data.carId, startDate, endDate)
    if (!availability.available) {
      return NextResponse.json(
        { error: availability.message, code: availability.reason, params: availability.params },
        { status: 409 },
      )
    }

    // --- Server-side price calculation (never trust client) ---
    // The rate is read here and snapshotted onto the Booking and Commission
    // rows, so a later rate change never rewrites historical bookings.
    //
    // It comes from the owner's plan when that plan sets one, so a higher
    // subscription can buy a smaller cut, and falls back to the platform rate
    // otherwise.
    const commissionRatePercent = await getCommissionRateForOwner(
      car.ownerId,
      undefined,
      car.countryCode,
    )

    // --- Pickup point ---
    // Ids are prefixed by the client so we know which table they point at:
    // "platform_<id>" or "owner_<id>". An owner's point must belong to this
    // car and be approved, and its delivery fee is the one charged.
    const platformLocationId = data.pickupLocationId?.startsWith('platform_')
      ? data.pickupLocationId.replace('platform_', '')
      : null
    const ownerLocationId = data.pickupLocationId?.startsWith('owner_')
      ? data.pickupLocationId.replace('owner_', '')
      : null

    let deliveryFee = 0
    if (ownerLocationId) {
      const point = await db.ownerLocation.findFirst({
        where: { id: ownerLocationId, carId: car.id, isApproved: true },
        select: { deliveryFee: true },
      })
      if (!point) {
        return NextResponse.json(
          { error: 'That pickup point is not available for this car. Please choose another.', code: 'PICKUP_UNAVAILABLE' },
          { status: 400 },
        )
      }
      deliveryFee = point.deliveryFee ?? 0
    } else if (platformLocationId) {
      const point = await db.platformLocation.findFirst({
        where: { id: platformLocationId, isActive: true },
        select: { id: true },
      })
      if (!point) {
        return NextResponse.json(
          { error: 'That pickup point is not available. Please choose another.', code: 'PICKUP_UNAVAILABLE' },
          { status: 400 },
        )
      }
    }

    const pricing = calculateBookingPrice({
      commissionRatePercent,
      tripScope: data.tripScope,
      startDate,
      endDate,
      withDriver: data.withDriver,
      deliveryFee,
      pricingMatrix: {
        perDayInCity: car.pricing.perDayInCity,
        perDayOutsideCity: car.pricing.perDayOutsideCity,
        perWeekInCity: car.pricing.perWeekInCity,
        perWeekOutsideCity: car.pricing.perWeekOutsideCity,
        perMonth: car.pricing.perMonth,
        driverSurchargePerDay: car.pricing.driverSurchargePerDay ?? 0,
        depositAmount: car.pricing.depositAmount ?? 0,
        depositEnabled: car.pricing.depositEnabled,
      },
    })

    // --- Who is booking ---
    // Every booking is made from an account. A guest fills in the form, then
    // signs in, or creates an account on the spot with the details they
    // already gave (components/booking/BookingWizard.tsx). Bookings used to
    // create accounts here, and attached a booking to whoever already owned
    // the number typed in, so anyone could book in a stranger's name.
    if (!session?.user?.id) {
      const phone = normalizeRwandaPhone(data.clientPhone)
      if (!phone) {
        return NextResponse.json(
          { error: 'Please enter a valid Rwandan phone number.', code: 'INVALID_PHONE' },
          { status: 400 },
        )
      }
      const existingUser = await db.user.findUnique({
        where: { phone },
        select: { id: true },
      })
      if (existingUser) {
        return NextResponse.json(
          {
            error: 'This phone number already has a ZuriDrive account. Please sign in to book.',
            signInRequired: true,
          },
          { status: 409 },
        )
      }
      return NextResponse.json(
        {
          error: 'Create your account to send this request.',
          accountRequired: true,
          phone,
        },
        { status: 401 },
      )
    }

    // Checked in the database: a suspension has to stop bookings at once,
    // not when the sign-in token next refreshes.
    const me = await db.user.findUnique({
      where: { id: session.user.id },
      select: { isSuspended: true },
    })
    if (!me || me.isSuspended) {
      return NextResponse.json(
        { error: 'Your account is suspended. Please contact support.', code: 'SUSPENDED' },
        { status: 403 },
      )
    }
    const userId = session.user.id

    // The owner relies on reaching the renter at handover, so once codes can
    // be sent the number has to be proven before a request goes out.
    const verification = await getPhoneVerification(userId)
    if (verification.blocked) {
      return NextResponse.json(
        {
          error: 'Please confirm your phone number to send this request.',
          phoneVerificationRequired: true,
        },
        { status: 403 },
      )
    }

    // Booking is agreeing again, to whatever the terms are now.
    await db.user.update({
      where: { id: userId },
      data: { termsVersion: TERMS_VERSION, termsAcceptedAt: new Date() },
    })

    // A few requests waiting on owners at once is plenty for a real renter;
    // more is a way of holding many cars' dates. Unpaid requests count only
    // for as long as an unanswered one would.
    const openRequests = await db.booking.count({
      where: {
        clientId: userId,
        OR: [
          { status: 'AWAITING_OWNER_CONFIRMATION' },
          {
            status: 'PENDING_PAYMENT',
            createdAt: { gte: new Date(Date.now() - hoursToMs(await requestWindowHours())) },
          },
        ],
      },
    })
    if (openRequests >= MAX_OPEN_REQUESTS) {
      return NextResponse.json(
        {
          error: `You already have ${MAX_OPEN_REQUESTS} requests waiting for an answer. Please wait for an owner to reply, or cancel one, before sending another.`,
          code: 'REQUEST_CAP',
          params: { count: MAX_OPEN_REQUESTS },
        },
        { status: 409 },
      )
    }

    // --- Generate booking reference ---
    // Format: ZD-YYYYMMDD-XXXX (readable, unique enough for display)
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase()
    const bookingReference = `ZD-${dateStr}-${randomSuffix}`

    // Every rate is charged per day, so this is the rate itself.
    const baseRatePerDay = pricing.baseRate

    // --- Atomic transaction: Booking + Location + fee Payment + Commission ---
    //
    // The renter pays ZuriDrive the booking fee (the commission) now, and the
    // owner everything else at pickup; see lib/booking/fee.ts. Before a
    // payment provider is connected the fee is not collected at all.
    const settlesDirectly = !paymentsEnabled()

    const agreementPlace = agreementTerms
      ? await pickupPlace({ platformLocationId, ownerLocationId, customText: data.customLocationText })
      : null

    const result = await db.$transaction(async (tx) => {
      // 1. Create booking
      const booking = await tx.booking.create({
        data: {
          reference: bookingReference,
          carId: data.carId,
          clientId: userId,
          rentalType: pricing.rentalType,
          tripScope: pricing.baseRateDetail.scope,
          startDate,
          endDate,
          driverRequested: data.withDriver,
          totalDays: pricing.durationDays,
          // Waits at PENDING_PAYMENT for the fee; set below once we know
          // whether anything is left to pay.
          status: 'PENDING_PAYMENT',

          // Pricing snapshot — immutable once written
          baseRatePerDay,
          baseAmount: pricing.baseAmount,
          driverTotal: pricing.driverSurchargeTotal,
          deliveryFee: pricing.deliveryFee,
          subtotal: pricing.subtotalBeforeDeposit,
          // Snapshotted alongside the rate, and for the same reason: the
          // booking has to stay readable in the terms it was made under. The
          // car's market decides it — a car listed in Kampala is priced in
          // shillings whoever is booking it and wherever they are.
          currency: car.country.currency,
          renterNote: data.renterNote?.trim() || null,
          // Flagged, never blocked: renters and owners exchange numbers
          // through the platform as a matter of course, and a false positive
          // on a flight number would be infuriating. This only means somebody
          // can see a pattern later if one appears.
          renterNoteHasContact: data.renterNote
            ? hasContactDetails(data.renterNote)
            : false,
          commissionRate: pricing.commissionRate,
          commissionAmount: pricing.commissionAmount,
          ownerEarnings: pricing.ownerEarnings,
          depositAmount: pricing.depositAmount,

          // The renter confirms at checkout that they hold a valid licence and
          // will present it at handover. We record that they said so, not the
          // document itself - see the identity-check note on the Booking model.
          licenceAttestedAt: data.licenceAttested ? new Date() : null,
          termsVersion: TERMS_VERSION,
        },
      })

      // 2. Create booking location record
      await tx.bookingLocation.create({
        data: {
          bookingId: booking.id,
          platformLocationId,
          ownerLocationId,
          customDescription: data.customLocationText,
          customLatitude: data.customLocationLat,
          customLongitude: data.customLocationLng,
        },
      })

      // 2b. The rental agreement the renter accepted, as it stands now.
      if (agreementTerms) {
        await saveBookingAgreement(tx, {
          bookingId: booking.id,
          renterId: userId,
          locale: localeFromRequest(req),
          terms: agreementTerms,
          facts: agreementFacts({
            reference: bookingReference,
            renterName: data.clientName.trim(),
            car,
            currency: car.country.currency,
            start: startDate,
            end: endDate,
            place: agreementPlace ?? '—',
            withDriver: data.withDriver,
            scope: pricing.baseRateDetail.scope,
            pricing,
            feeOnline: !settlesDirectly,
          }),
        })
      }

      // 3. A promo code comes off the fee first, then credit from an earlier
      //    booking goes toward what is left. Only when the fee is actually
      //    collected: with nothing to pay, a code or credit would just be
      //    used up for nothing. A code that no longer works stops the booking,
      //    so the renter is never charged more than they were shown.
      const promo =
        !settlesDirectly && data.promoCode
          ? await redeemPromoCode(tx, {
              code: data.promoCode,
              userId,
              bookingId: booking.id,
              fee: pricing.commissionAmount,
              currency: car.country.currency,
            })
          : null
      const promoDiscount = promo?.discount ?? 0
      const creditApplied = settlesDirectly
        ? 0
        : await applyCredit(tx, {
            userId,
            bookingId: booking.id,
            fee: pricing.commissionAmount - promoDiscount,
            currency: car.country.currency,
          })
      const feeDue = settlesDirectly ? 0 : pricing.commissionAmount - promoDiscount - creditApplied

      // Nothing left to pay (fee not collected yet, or credit covered it):
      // the request goes straight to the owner.
      const goesToOwner = feeDue === 0
      const now = new Date()
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          feeCreditApplied: creditApplied,
          promoDiscount,
          status: goesToOwner ? 'AWAITING_OWNER_CONFIRMATION' : 'PENDING_PAYMENT',
          paymentConfirmedAt: goesToOwner && !settlesDirectly ? now : null,
        },
      })

      // 4. The fee payment. Only the fee: the rest of the rental and the
      //    deposit go to the owner at pickup, so they never pass through the
      //    platform's ledger. A booking where nothing is collected still gets
      //    a row, at zero, as the record that it happened.
      const payment = await tx.payment.create({
        data: {
          bookingId: booking.id,
          currency: car.country.currency,
          method: settlesDirectly ? 'DIRECT' : data.paymentMethod,
          status: goesToOwner ? 'CONFIRMED' : 'PENDING',
          confirmedAt: goesToOwner ? now : null,
          rentalAmount: feeDue,
          depositAmount: 0,
          totalAmount: feeDue,
        },
      })

      // 5. The commission row is ZuriDrive's revenue on this booking: the
      //    fee. Not written when the fee is not collected.
      if (!settlesDirectly) {
        await tx.commission.create({
          data: {
            bookingId: booking.id,
            currency: car.country.currency,
            rate: pricing.commissionRate,
            baseAmount: pricing.commissionableSubtotal,
            commissionAmount: pricing.commissionAmount,
            netOwnerAmount: pricing.ownerEarnings,
          },
        })
      }

      return { booking: updated, payment, feeDue, creditApplied, promoDiscount }
    })

    // --- Tell the owner ---
    // Only once the request is really theirs to answer. A request still
    // waiting for its fee is told to them when the payment clears
    // (lib/payments/settle.ts), so they never chase one that is never paid.
    if (car.owner.user.phone && result.booking.status === 'AWAITING_OWNER_CONFIRMATION') {
      await sendSms({
        to: car.owner.user.phone,
        type: NotificationType.BOOKING_REQUEST,
        userId: car.owner.user.id,
        messageKey: 'newBookingRequest',
        params: {
          owner: car.owner.user.name ?? 'Owner',
          car: `${car.make} ${car.model}`,
          start: startDate,
          end: endDate,
          // What the owner is paid at pickup, deposit aside.
          amount: formatMoney(pricing.subtotalBeforeDeposit - pricing.commissionAmount),
          reference: bookingReference,
          // The owner's answer window, as the admin has set it.
          hours: await requestWindowHours(),
        },
      })
    }

    const response = NextResponse.json({
      success: true,
      bookingId: result.booking.id,
      bookingReference,
      paymentId: result.payment.id,
      status: result.booking.status,
      feeDue: result.feeDue,
      creditApplied: result.creditApplied,
      promoDiscount: result.promoDiscount,
      dueAtPickup: pricing.subtotalBeforeDeposit - pricing.commissionAmount + pricing.depositAmount,
      subtotal: pricing.subtotalBeforeDeposit,
      depositAmount: pricing.depositAmount,
      paymentMethod: data.paymentMethod,
    })

    return response
  } catch (error) {
    // The code stopped working between the check and the booking (used up,
    // ended, the monthly limit reached). Nothing was written.
    if (error instanceof PromoRefusedError) {
      return NextResponse.json(
        { error: PROMO_REFUSAL_MESSAGE[error.reason], promoReason: error.reason },
        { status: 409 },
      )
    }

    // Someone else booked these dates in the moment between the availability
    // check and the write. The database refuses the overlap — see the
    // bookings_no_overlap constraint — and that is a conflict to explain, not
    // a server fault to apologise for.
    if (
      error instanceof Error &&
      error.message.includes('bookings_no_overlap')
    ) {
      return NextResponse.json(
        {
          error:
            'Someone just booked these dates. Please pick different dates and try again.',
          code: 'DATES_JUST_TAKEN',
        },
        { status: 409 },
      )
    }

    console.error('[POST /api/bookings]', error)
    return NextResponse.json(
      {
        error: 'Something went wrong while creating your booking. Please try again.',
        code: 'SERVER_ERROR',
      },
      { status: 500 },
    )
  }
}
