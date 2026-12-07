/**
 * /r/CODE — a friend's invite link. Sends people to sign up with the code;
 * /r/CODE?as=owner goes to owner signup. See lib/referrals.ts.
 */

import { redirect } from "@/i18n/navigation";
import { normalizeReferralCode } from "@/lib/referrals";

export default function InviteLink({
  params,
  searchParams,
}: {
  params: { locale: string; code: string };
  searchParams: { as?: string };
}) {
  const code = normalizeReferralCode(params.code);
  const path = searchParams.as === "owner" ? "/signup/owner" : "/signup";
  redirect({ href: code ? `${path}?ref=${code}` : path, locale: params.locale });
}
