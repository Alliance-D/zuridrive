/** /owner/invite — invite other owners (free plan months) or renters (credit). */

import { getTranslations } from "next-intl/server";
import { requireOwnerProfile } from "@/lib/owner";
import InviteOverview from "@/components/referrals/InviteOverview";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "referrals" });
  return { title: `${t("title")} — ZuriDrive` };
}

export default async function OwnerInvitePage({ params }: { params: { locale: string } }) {
  const { profile } = await requireOwnerProfile();
  return (
    <div className="mx-auto max-w-3xl">
      <InviteOverview userId={profile.userId} locale={params.locale} isOwner />
    </div>
  );
}
