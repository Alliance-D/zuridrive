/**
 * /agreement/[bookingId] — the rental agreement kept with a booking, in the
 * language and version the renter accepted. For the renter, the owner, and
 * admins who handle bookings. Printable. See lib/agreement.ts.
 */

import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireModuleAccess } from "@/lib/api-guard";
import { renderBookingAgreement } from "@/lib/agreement";
import { Link } from "@/i18n/navigation";
import { AgreementBody } from "@/components/agreement/AgreementDocument";
import PrintButton from "@/components/agreement/PrintButton";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "agreement.ui" });
  return { title: `${t("previewTitle")} — ZuriDrive`, robots: { index: false } };
}

/** The plate shows to the renter once the owner has confirmed the trip. */
const CONFIRMED = new Set(["CONFIRMED", "ACTIVE", "COMPLETED", "DISPUTED"]);

export default async function AgreementPage({ params }: { params: { locale: string; bookingId: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(`/${params.locale}/login`);
  const t = await getTranslations({ locale: params.locale, namespace: "agreement.ui" });

  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    select: {
      id: true,
      status: true,
      clientId: true,
      ownerConfirmedAt: true,
      autoConfirmedAt: true,
      car: { select: { owner: { select: { userId: true } } } },
      agreement: true,
    },
  });
  if (!booking?.agreement) notFound();

  const viewer = session.user.id;
  const isRenter = booking.clientId === viewer;
  const isOwner = booking.car.owner.userId === viewer;
  const isAdmin = !isRenter && !isOwner && (await requireModuleAccess(viewer, "BOOKING_MANAGER"));
  if (!isRenter && !isOwner && !isAdmin) notFound();

  const agreement = renderBookingAgreement(booking.agreement, {
    showPlate: !isRenter || CONFIRMED.has(booking.status),
    confirmedAt: CONFIRMED.has(booking.status) ? booking.ownerConfirmedAt ?? booking.autoConfirmedAt : null,
  });
  const back = isRenter
    ? `/dashboard/bookings/${booking.id}`
    : isOwner
      ? `/owner/bookings/${booking.id}`
      : `/admin/bookings/${booking.id}`;

  return (
    <main className="min-h-screen bg-bone py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={back} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand no-underline hover:underline">
            <ArrowLeft size={15} aria-hidden /> {t("back")}
          </Link>
          <PrintButton label={t("print")} />
        </div>
        <div className="rounded-[1.25rem] border border-sand-dark bg-white p-6 sm:p-10 print:border-0 print:p-0">
          <p className="mb-6 rounded-xl bg-bone px-4 py-3 text-sm text-ink-soft print:hidden">{t("pageNote")}</p>
          <AgreementBody agreement={agreement} lang={booking.agreement.locale} />
        </div>
      </div>
    </main>
  );
}
