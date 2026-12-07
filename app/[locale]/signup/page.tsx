/** /signup — client account creation. */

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
  return { title: `${t("signUpTitle")} — ZuriDrive` };
}

export default async function SignupPage({
  params,
  searchParams,
}: {
  params: { locale: string };
  searchParams: { ref?: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "auth" });
  const { invite, invitesOn } = await signupInvite(searchParams.ref, "CLIENT");
  return (
    <AuthShell
      photo="/images/photos/swift-kigali.jpg"
      headline={t("signupPanelTitle")}
      points={[t("signupPanelPoint1"), t("signupPanelPoint2"), t("signupPanelPoint3")]}
    >
      <SignupForm role="CLIENT" invite={invite} invitesOn={invitesOn} />
    </AuthShell>
  );
}
