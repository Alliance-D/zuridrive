/**
 * app/book/[carId]/confirmation/page.tsx
 *
 * Server component: loads booking details by ID.
 * Renders animated confirmation screen.
 *
 * Shown only to the renter, signed in: it carries their name, phone, pickup
 * place and prices. Anyone else holding the link gets "not found", so the
 * page does not even confirm the booking exists.
 */

import { rentalDueAtPickup } from '@/lib/booking/fee'
import { notFound } from 'next/navigation'
import { requestWindowHours } from '@/lib/booking/request-expiry'
import { getSession } from '@/lib/auth'
import { ownerDisplayName } from '@/lib/owner-identity'
import { db } from '@/lib/db'
import { ConfirmationScreen } from '@/components/booking/ConfirmationScreen'
import Navbar from '@/components/navbar'

interface Props {
  params: { carId: string }
  searchParams: { bookingId?: string; method?: string }
}

export default async function ConfirmationPage({ params, searchParams }: Props) {
  if (!searchParams.bookingId) notFound()

  const booking = await db.booking.findUnique({
    where: { id: searchParams.bookingId },
    include: {
      car: {
        include: {
          photos: { take: 1, orderBy: { order: 'asc' } },
          owner: { include: { user: { select: { name: true, phone: true } } } },
        },
      },
      client: {
        select: { name: true, phone: true, email: true },
      },
      location: {
        include: {
          platformLocation: true,
          ownerLocation: true,
        },
      },
      payments: { where: { isVoided: false }, select: { method: true } },
    },
  })

  if (!booking || booking.car.id !== params.carId) notFound()

  const session = await getSession()
  if (!session?.user?.id || session.user.id !== booking.clientId) notFound()

  // Serialize for client component
  const bookingData = {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    startDate: booking.startDate.toISOString(),
    endDate: booking.endDate.toISOString(),
    rentalType: booking.rentalType,
    tripScope: booking.tripScope,
    withDriver: booking.driverRequested,
    baseAmount: booking.baseAmount,
    driverSurchargeTotal: booking.driverTotal,
    deliveryFee: booking.deliveryFee,
    subtotal: booking.subtotal,
    depositAmount: booking.depositAmount,
    bookingFee: booking.commissionAmount,
    feeCreditApplied: booking.feeCreditApplied,
    promoDiscount: booking.promoDiscount,
    // Bookings made while online payments were off have only a DIRECT row.
    feeCollected: booking.payments.some((p) => p.method !== 'DIRECT'),
    rentalDueAtPickup: rentalDueAtPickup(booking),
    paymentMethod: searchParams.method === 'bank' ? 'BANK_TRANSFER' : 'MTN_MOMO',
    car: {
      make: booking.car.make,
      model: booking.car.model,
      year: booking.car.year,
      coverPhotoUrl: booking.car.photos[0]?.url ?? null,
      ownerName: ownerDisplayName(booking.car.owner, 'Owner'),
      // Not shared until the owner accepts (lib/booking/contact.ts).
      ownerPhone: '',
    },
    client: {
      name: booking.client.name ?? '',
      phone: booking.client.phone ?? '',
    },
    pickupLocation:
      booking.location?.platformLocation?.name ??
      booking.location?.ownerLocation?.name ??
      booking.location?.customDescription ??
      'To be confirmed',
  }

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />
      <ConfirmationScreen booking={bookingData} confirmHours={await requestWindowHours()} />
    </div>
  )
}
