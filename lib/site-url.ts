/**
 * lib/site-url.ts — the public origin, for anything that needs an absolute URL
 * outside a request (the sitemap, robots.txt).
 *
 * NEXTAUTH_URL is already required in every deployment and already holds
 * exactly this, so it is reused rather than adding a second variable that can
 * drift from it.
 */

export function siteUrl(): string {
  return (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}
