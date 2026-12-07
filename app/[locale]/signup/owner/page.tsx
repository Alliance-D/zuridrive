/** /signup/owner — owner account creation, then straight into onboarding. */

import SignupForm from "@/components/auth/SignupForm";
import { getTranslations } from "next-intl/server";
import AuthShell from "@/components/auth/AuthShell";
import { signupInvite } from "@/lib/referral-invite";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "auth" });
  return { title: `${t("becomeOwnerTitle")} — ZuriDrive` };
}

export default async function OwnerSignupPage({
  params,
  searchParams,
}: {
  params: { locale: string };
  searchParams: { ref?: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "auth" });
  const { invite, invitesOn } = await signupInvite(searchParams.ref, "OWNER");
  return (
    <AuthShell
      photo="/images/photos/prado-musanze.jpg"
      headline={t("ownerPanelTitle")}
      points={[t("ownerPanelPoint1"), t("ownerPanelPoint2"), t("ownerPanelPoint3")]}
    >
      <SignupForm role="OWNER" invite={invite} invitesOn={invitesOn} />
    </AuthShell>
  );
}
