/**
 * What an admin may change while viewing the site as someone (lib/view-as.ts).
 *
 * Kept free of database imports so middleware.ts can use it: middleware is
 * the one place every API request passes through, which is what makes "view
 * only" true everywhere rather than in the routes someone remembered.
 *
 *   VIEW  every change is refused.
 *   ACT   changes are allowed, once the admin has confirmed a second time,
 *         except the never-allowed list: the password, the phone number,
 *         payout (MoMo and bank) details, paying for something, and closing
 *         the account. Payout details are also checked in the owner profile
 *         route itself, because that form saves other fields too.
 */

export const VIEW_AS_MINUTES = 30;

export type ViewAsMode = "VIEW" | "ACT";

/** Still allowed while viewing: ending the view, and the session itself. */
const ALWAYS_ALLOWED: RegExp[] = [
  /^\/api\/admin\/view-as(\/|$)/,
  /^\/api\/auth\/(session|signout|csrf|providers|_log)(\/|$)/,
];

/** Never allowed while viewing, even after the second confirmation. */
const NEVER: { method?: string; path: RegExp }[] = [
  { path: /^\/api\/me\/password(\/|$)/ }, // password
  { method: "DELETE", path: /^\/api\/me\/?$/ }, // closing the account
  { path: /^\/api\/auth\/(otp|reset-password|signup|callback)(\/|$)/ }, // codes, resets, new accounts, signing in
  { path: /^\/api\/me\/phone(\/|$)/ }, // the phone number
  { path: /^\/api\/bookings\/[^/]+\/payment(\/|$)/ }, // paying with their MoMo
  { path: /^\/api\/owner\/subscription(\/|$)/ }, // paying for a plan
];

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

export type ViewAsRefusal = "viewOnly" | "never";

/** Null when the request may go ahead. */
export function viewAsRefusal(method: string, path: string, mode: ViewAsMode): ViewAsRefusal | null {
  const m = method.toUpperCase();
  if (READS.has(m)) return null;
  if (ALWAYS_ALLOWED.some((r) => r.test(path))) return null;
  if (NEVER.some((r) => (!r.method || r.method === m) && r.path.test(path))) return "never";
  return mode === "ACT" ? null : "viewOnly";
}

export const VIEW_AS_MESSAGES: Record<ViewAsRefusal, string> = {
  viewOnly: "You're viewing this account. Changes are off until you choose to act on it.",
  never: "This can't be done while viewing someone's account.",
};
