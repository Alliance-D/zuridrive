/**
 * /owner/fleet/new — list a car
 *
 * Server component: loads the neighbourhood list the wizard needs, then hands
 * off to the client wizard.
 */

import { redirect } from "next/navigation";
import { localePath, loginPath } from "@/lib/navigation";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import CarListingWizard from "@/components/owner/car-form/CarListingWizard";
import { getCommissionRateForOwner, getOwnerAllowance } from "@/lib/subscriptions/limits";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "owner" });
  return { title: `${t("listACar")} — ZuriDrive` };
}

export default async function NewCarPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "owner" });
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(await loginPath("/owner/fleet/new"));

  const profile = await prisma.carOwnerProfile.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (!profile) redirect(await localePath("/owner/onboarding"));

  // Stop here rather than letting them fill in five steps and be rejected.
  const allowance = await getOwnerAllowance(profile.id);
  if (!allowance.canListMore) {
    return (
      <div className="border border-sand-dark mx-auto max-w-lg rounded-[1.25rem] bg-white p-8 text-center">
        <h1 className="text-base font-semibold text-ink">
          {t("usedAllListings")}
        </h1>
        {allowance.reason && (
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">
            {t(`allowance.${allowance.reason.key}`, { ...allowance.reason })}
          </p>
        )}
        <p className="mt-2 text-xs text-ink-faint">
          {t("listingsUsedPlain", {
            used: allowance.used,
            max:
              allowance.maxListings === null
                ? t("unlimited")
                : allowance.maxListings,
          })}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Link
            href={routes.ownerSubscription}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            {t("seePlansShort")}
          </Link>
          <Link
            href={routes.ownerFleet}
            className="rounded-lg border border-sand-dark px-4 py-2 text-sm font-semibold text-ink-muted hover:border-brand"
          >
            {t("backToFleet")}
          </Link>
        </div>
      </div>
    );
  }

  const neighborhoods = await prisma.neighborhood.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">{t("addACar")}</h1>
      </div>
      <CarListingWizard
        neighborhoods={neighborhoods}
        commissionRatePercent={await getCommissionRateForOwner(profile.id)}
      />
    </div>
  );
}
