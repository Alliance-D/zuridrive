/**
 * Middleware: locales for pages, and "view only" for the API.
 *
 * Pages: redirects an unprefixed path to the visitor's best-matching locale,
 * using the NEXT_LOCALE cookie first and Accept-Language after, so someone
 * whose phone is set to Kinyarwanda lands on /rw without being asked anything.
 *
 * API: while an admin is viewing the site as someone (lib/view-as.ts), every
 * request that changes something is checked against lib/view-as-rules.ts.
 * This is the one place all API requests pass through, so the rule holds for
 * every route, including ones written later. Reads pass straight through, and
 * the API is never given a locale prefix.
 *
 * Static assets and Next internals are skipped: they have no language and
 * change nothing.
 */

import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { routing } from "@/i18n/routing";
import { VIEW_AS_MESSAGES, viewAsRefusal } from "@/lib/view-as-rules";

const locales = createMiddleware(routing);

export default async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (!path.startsWith("/api/")) return locales(req);

  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return NextResponse.next();
  const token = await getToken({ req });
  const view = token?.viewAs;
  if (view && view.exp > Date.now()) {
    const refusal = viewAsRefusal(req.method, path, view.mode);
    if (refusal) {
      return NextResponse.json({ error: VIEW_AS_MESSAGES[refusal], viewAs: refusal }, { status: 403 });
    }
  }
  return NextResponse.next();
}

export const config = {
  // The backslash must be escaped. "\." inside a string literal is just ".",
  // which turned the lookahead into `.*..*` — a pattern matching any path of
  // two characters or more. The matcher therefore excluded everything except
  // "/", so no unprefixed path was ever redirected to a locale; /cars, /login
  // and /owner/onboarding all fell through to a 404 instead.
  // tests/unit/middleware-matcher.test.ts checks this stays escaped.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)", "/api/:path*"],
};
