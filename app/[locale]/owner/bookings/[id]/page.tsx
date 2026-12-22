/**
 * app/owner/bookings/[bookingId]/page.tsx
 *
 * Owner-facing booking detail page.
 * Reuses the same BookingDetailView component.
 * Adds owner-specific action: accept/reject (when AWAITING_OWNER_CONFIRMATION).
 */

import { notFound, redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { loginPath } from '@/lib/navigation'
import { getTranslations } from 'next-intl/server'
import { db } from '@/lib/db'
import { BookingDetailView } from '@/components/trip/BookingDetailView'
import { OwnerConfirmBanner } from '@/components/trip/OwnerConfirmBanner'
import { requestExpiresAt, requestWindowHours } from '@/lib/booking/request-expiry'
import { cancelConsequence } from '@/lib/booking/cancel-consequence'
import { rentalDueAtPickup } from '@/lib/booking/fee'
import { contactShared } from '@/lib/booking/contact'
import CancelBookingButton from '@/components/trip/CancelBookingButton'

export default async function OwnerBookingDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect(await loginPath())

  const booking = await db.booking.findUnique({
    where: { id: params.id },
    include: {
      car: {
        include: {
          photos: { take: 1, orderBy: { order: 'asc' } },
          fuelPolicy: true,
          owner: {
            include: {
              user: { select: { id: true, name: true, phone: true } },
            },
          },
        },
      },
      client: { select: { id: true, name: true, phone: true } },
      location: {
        include: { platformLocation: true, ownerLocation: true },
      },
      payments: {
        where: { isVoided: false },
        orderBy: { createdAt: 'desc' },
        select: {
          status: true,
          method: true,
          rentalAmount: true,
          depositAmount: true,
          totalAmount: true,
          confirmedAt: true,
          proofUrl: true,
        },
      },
      deposit: {
        include: { movements: { orderBy: { createdAt: 'asc' } } },
      },
      conditionPhotos: { where: { isDeleted: false }, orderBy: { createdAt: 'asc' } },
      dispute: true,
      creditIssued: { select: { amount: true } },
      // One review per booking, always written by the client.
      review: true,
    },
  })

  if (!booking) notFound()

  // Must be the car's owner
  const isOwner = booking.car.owner.user.id === session.user.id
  if (!isOwner) notFound()

  const awaitingConfirmation = booking.status === 'AWAITING_OWNER_CONFIRMATION'

  // The live payment is the newest non-voided row.
  const payment = booking.payments[0] ?? null
  const ownerUserId = booking.car.owner.user.id

  // The earliest retainUntil across surviving photos is when they start to go.
  const photoDeleteAt = booking.conditionPhotos
    .map((p) => p.retainUntil)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime())[0] ?? null

  // A booking made while online payments were off has only a DIRECT row: its
  // fee was never charged.
  const feeCollected = booking.payments.some((p) => p.method !== 'DIRECT')

  // Numbers are exchanged only once the owner accepts.
  const shared = contactShared(booking.status)

  const data = {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    rentalType: booking.rentalType,
    tripScope: booking.tripScope,
    startDate: booking.startDate.toISOString(),
    endDate: booking.endDate.toISOString(),
    withDriver: booking.driverRequested,
    baseAmount: booking.baseAmount,
    driverSurchargeTotal: booking.driverTotal,
    deliveryFee: booking.deliveryFee,
    subtotal: booking.subtotal,
    bookingFee: booking.commissionAmount,
    feeCreditApplied: booking.feeCreditApplied,
    promoDiscount: booking.promoDiscount,
    feeCollected,
    rentalDueAtPickup: rentalDueAtPickup(booking),
    depositAmount: booking.depositAmount,
    creditIssued: booking.creditIssued?.amount ?? 0,
    clientConfirmedReturn: booking.clientConfirmedReturn,
    ownerConfirmedReturn: booking.ownerConfirmedReturn,
    conditionPhotosDeleteAt: photoDeleteAt?.toISOString() ?? null,
    car: {
      make: booking.car.make,
      model: booking.car.model,
      year: booking.car.year,
      coverPhotoUrl: booking.car.photos[0]?.url ?? null,
      fuelPolicyType: booking.car.fuelPolicy?.type ?? null,
      fuelRefuelFee: booking.car.fuelPolicy?.refuelingFee ?? null,
      ownerName: booking.car.owner.user.name ?? 'You',
      ownerId: ownerUserId,
      ownerPhone: shared ? booking.car.owner.user.phone ?? '' : '',
    },
    client: {
      id: booking.client.id,
      name: booking.client.name ?? '',
      phone: shared ? booking.client.phone ?? '' : '',
    },
    pickupLocation:
      booking.location?.platformLocation?.name ??
      booking.location?.ownerLocation?.name ??
      booking.location?.customDescription ?? null,
    payment: payment
      ? {
          status: payment.status,
          method: payment.method,
          amount: payment.totalAmount,
          confirmedAt: payment.confirmedAt?.toISOString() ?? null,
        }
      : null,
    deposit: booking.deposit
      ? {
          id: booking.deposit.id,
          amount: booking.deposit.amount,
          status: booking.deposit.status,
          releasedAt: booking.deposit.releasedAt?.toISOString() ?? null,
          withheldAmount: booking.deposit.ownerAwardAmount ?? 0,
          releasedAmount: booking.deposit.clientRefundAmount ?? 0,
          movements: booking.deposit.movements.map((m) => ({
            type: m.toStatus,
            amount: m.amount,
            reason: m.reason,
            createdAt: m.createdAt.toISOString(),
          })),
        }
      : null,
    conditionPhotos: booking.conditionPhotos.map((p) => ({
      id: p.id,
      url: p.url,
      phase: (p.isPreTrip ? 'PRE_TRIP' : 'POST_TRIP') as 'PRE_TRIP' | 'POST_TRIP',
      uploadedBy: (p.uploadedById === ownerUserId ? 'OWNER' : 'CLIENT') as
        | 'OWNER'
        | 'CLIENT',
      createdAt: p.createdAt.toISOString(),
    })),
    dispute: booking.dispute
      ? {
          id: booking.dispute.id,
          category: booking.dispute.type,
          description: booking.dispute.description,
          status: booking.dispute.status,
          openedAt: booking.dispute.createdAt.toISOString(),
        }
      : null,
    hasReviewed: false,
    hasAgreement: (await db.bookingAgreement.count({ where: { bookingId: booking.id } })) > 0,
    viewerRole: 'OWNER' as const,
  }

  const t = await getTranslations('owner')

  // The owner's answer window, as the admin has set it.
  const windowHours = await requestWindowHours()

  return (
    <div>
      {/* Owner accept/reject banner — shown only when awaiting confirmation */}
      {awaitingConfirmation && (
        <OwnerConfirmBanner
          bookingId={booking.id}
          bookingRef={booking.reference}
          clientName={booking.client.name ?? 'Client'}
          startDate={booking.startDate.toISOString()}
          endDate={booking.endDate.toISOString()}
          totalAmount={data.rentalDueAtPickup + data.depositAmount}
          deadline={requestExpiresAt(booking, windowHours).toISOString()}
          windowHours={windowHours}
        />
      )}
      {/* What the renter asked the owner to know. Shown above the booking
          detail because it is the part with something to act on — a flight
          time is no use discovered after the handover. */}
      {booking.renterNote && (
        <div className="mx-auto mb-5 max-w-6xl">
          <div className="rounded-[1.25rem] border border-accent/40 bg-accent/10 p-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              {t('renterNoteHeading')}
            </p>
            <p className="whitespace-pre-wrap text-sm text-ink-muted">
              {booking.renterNote}
            </p>
          </div>
        </div>
      )}

      <BookingDetailView
        booking={data}
        footer={
          ['PENDING_PAYMENT','PAYMENT_CONFIRMED','AWAITING_OWNER_CONFIRMATION','CONFIRMED'].includes(booking.status) && (
            <CancelBookingButton
              bookingId={booking.id}
              viewerRole="OWNER"
              consequence={cancelConsequence(booking.status, 'OWNER', feeCollected)}
              fee={booking.commissionAmount}
            />
          )
        }
      />
    </div>
  )
}
