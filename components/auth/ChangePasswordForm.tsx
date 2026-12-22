"use client";

/**
 * The password form on /change-password. Changing the password signs out
 * every session, this one included, so it signs straight back in with the new
 * password and carries on to the account's home.
 */

import { signIn } from "next-auth/react";
import { useRouter } from "@/i18n/navigation";
import PasswordSection from "@/components/dashboard/PasswordSection";
import { resolveLandingPath } from "@/lib/auth/landing";

export default function ChangePasswordForm({ phone, role }: { phone: string; role: string }) {
  const router = useRouter();

  async function signBackIn(password: string) {
    const result = await signIn("phone-password", { phone, password, redirect: false });
    router.push(result?.error ? "/login" : resolveLandingPath(role));
    router.refresh();
  }

  return <PasswordSection hasPassword onChanged={signBackIn} />;
}
