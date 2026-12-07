/**
 * The invite shown on the signup pages, from the ?ref= in a friend's link.
 * Kept apart from lib/referrals.ts so the pages don't pull in the payout code.
 */

import { getPlatformSettings } from "@/lib/platform-settings";
import { findReferrer } from "@/lib/referrals";
import { formatMoney } from "@/lib/currency";
import type { SignupInvite } from "@/components/auth/SignupForm";

export async function signupInvite(
  ref: string | undefined,
  role: "CLIENT" | "OWNER",
): Promise<{ invite: SignupInvite | null; invitesOn: boolean }> {
  const settings = await getPlatformSettings();
  if (!settings.referralsEnabled) return { invite: null, invitesOn: false };
  const referrer = ref ? await findReferrer(ref) : null;
  if (!referrer) return { invite: null, invitesOn: true };
  return {
    invitesOn: true,
    invite: {
      code: referrer.code,
      firstName: referrer.firstName,
      welcome:
        role === "CLIENT" && settings.referralWelcomeAmount > 0
          ? formatMoney(settings.referralWelcomeAmount)
          : null,
    },
  };
}
