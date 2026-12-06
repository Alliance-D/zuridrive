/**
 * /owner/fleet/[id]/calendar — when a car can be rented
 *
 * The owner sets which days of the week the car is available (e.g. weekends
 * only), the shortest trip, and taps days to block or unblock them. Booked
 * days show who has the car. Ownership is checked here and in the API.
 */

import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/db";
import { requireOwnerProfile } from "@/lib/owner";
import { routes } from "@/lib/routes";
import { OCCUPYING_BOOKING_STATUSES } from "@/lib/booking/availability";
import { dayKey, dayStart, tripDayKeys } from "@/lib/booking/weekdays";
import CarCalendarManager from "@/components/owner/CarCalendarManager";
import type { BookedDay } from "@/components/owner/AvailabilityCalendar";
import { ChevronLeft } from "lucide-react";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "calendar" });
  return { title: `${t("title")} — ZuriDrive` };
}

/** "Patrick Mugisha" → "Patrick M." */
function shortName(name: string | null | undefined): string | undefined {
  if (!name) return undefined;
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
}

export default async function CarCalendarPage({
  params,
}: {
  params: { id: string; locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "calendar" });
  const { profile } = await requireOwnerProfile();

  const car = await prisma.car.findUnique({
    where: { id: params.id },
    select: {
      id: true, ownerId: true, make: true, model: true, year: true,
      availableWeekdays: true, minBookingDays: true, minNoticeHours: true,
    },
  });
  if (!car || car.ownerId !== profile.id) notFound();

  const from = dayStart(dayKey(new Date()));
  const [blocks, bookings] = await Promise.all([
    prisma.availabilityBlock.findMany({
      where: { carId: car.id, endDate: { gte: from } },
      select: { startDate: true, endDate: true },
    }),
    prisma.booking.findMany({
      where: {
        carId: car.id,
        status: { in: [...OCCUPYING_BOOKING_STATUSES] },
        endDate: { gte: from },
      },
      orderBy: { startDate: "asc" },
      select: { startDate: true, endDate: true, client: { select: { name: true } } },
    }),
  ]);

  const blocked = new Set<string>();
  for (const b of blocks) for (const k of tripDayKeys(b.startDate, b.endDate)) blocked.add(k);

  const booked: Record<string, BookedDay> = {};
  for (const b of bookings) {
    tripDayKeys(b.startDate, b.endDate).forEach((k, i) => {
      booked[k] = i === 0 ? { label: shortName(b.client.name) } : booked[k] ?? {};
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          href={routes.ownerFleetEdit(car.id)}
          className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink"
        >
          <ChevronLeft className="h-3 w-3" aria-hidden />
          {t("backToCar")}
        </Link>
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">
          {car.make} {car.model} · {t("title")}
        </h1>
        <p className="mt-1 text-[15px] text-ink-soft">{t("subtitle")}</p>
      </div>

      <CarCalendarManager
        carId={car.id}
        initialWeekdays={car.availableWeekdays}
        initialMinDays={car.minBookingDays ?? 1}
        initialNotice={car.minNoticeHours}
        initialBlocked={[...blocked]}
        booked={booked}
      />
    </div>
  );
}
