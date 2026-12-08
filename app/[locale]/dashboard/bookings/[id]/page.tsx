/**
 * app/dashboard/bookings/[bookingId]/page.tsx
 *
 * Client-facing booking detail page.
 * Server component: loads booking, determines user role, renders appropriate view.
 *
 * Shows:
 * - Full booking summary (car, dates, pricing, location)
 * - Status timeline
 * - Return confirmation / dispute buttons (when ACTIVE)
 * - Condition photo upload prompt (when CONFIRMED or ACTIVE)
 * - What was paid online, and what is paid to the owner at pickup
 * - Review prompt (when COMPLETED)
 */

import { notFound, redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { loginPath } from '@/lib/navigation'
import { db } from '@/lib/db'
import { BookingDetailView } from '@/components/trip/BookingDetailView'
import DashboardLayout from '@/components/dashboard/DashboardLayout'
import CancelBookingButton from '@/components/trip/CancelBookingButton'
import { cancelConsequence } from '@/lib/booking/cancel-consequence'
import { rentalDueAtPickup } from '@/lib/booking/fee'
import { contactShared } from '@/lib/booking/contact'

export default async function BookingDetailPage({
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
      client: {
        select: { id: true, name: true, phone: true },
      },
      location: {
        include: {
          platformLocation: true,
          ownerLocation: true,
        },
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
        include: {
          movements: { orderBy: { createdAt: 'asc' } },
        },
      },
      conditionPhotos: {
        where: { isDeleted: false },
        orderBy: { createdAt: 'asc' },
      },
      dispute: true,
      creditIssued: { select: { amount: true } },
      // Review is a one-to-one on Booking — it always belongs to the client.
      review: true,
    },
  })

  if (!booking) notFound()

  // Verify this user is either the client or the owner
  const isClient = booking.client.id === session.user.id
  const isOwner = booking.car.owner.user.id === session.user.id

  if (!isClient && !isOwner) notFound()

  // The live payment is the newest non-voided row.
  const payment = booking.payments[0] ?? null

  // Photos record only the uploader's id — resolve it to a role for display.
  const ownerUserId = booking.car.owner.user.id

  // The earliest retainUntil across surviving photos is when they start to go.
  const photoDeleteAt = booking.conditionPhotos
    .map((p) => p.retainUntil)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime())[0] ?? null

  // A booking made while online payments were off has only a DIRECT row: its
  // fee was never charged.
  const feeCollected = booking.payments.some((p) => p.method !== 'DIRECT')

  // Serialize for client component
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
      ownerName: booking.car.owner.user.name ?? 'Owner',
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
      booking.location?.customDescription ??
      null,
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
    hasReviewed: booking.review !== null,
    hasAgreement: (await db.bookingAgreement.count({ where: { bookingId: booking.id } })) > 0,
    viewerRole: (isClient ? 'CLIENT' : 'OWNER') as 'CLIENT' | 'OWNER',
  }

  // A booking can still be called off until the car is handed over.
  const canCancel = ['PENDING_PAYMENT','PAYMENT_CONFIRMED','AWAITING_OWNER_CONFIRMATION','CONFIRMED'].includes(booking.status)

  const unreadCount = await db.notification.count({
    where: { userId: session.user.id, isRead: false },
  })

  return (
    <DashboardLayout notificationCount={unreadCount}>
      <BookingDetailView
        booking={data}
        footer={
          canCancel && (
            <CancelBookingButton
              bookingId={booking.id}
              viewerRole={isClient ? 'CLIENT' : 'OWNER'}
              consequence={cancelConsequence(booking.status, isClient ? 'CLIENT' : 'OWNER', feeCollected)}
              fee={booking.commissionAmount}
            />
          )
        }
      />
    </DashboardLayout>
  )
}
