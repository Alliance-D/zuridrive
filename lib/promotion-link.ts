/**
 * Admins often type a website the way they'd say it, "rsog.org.rw", with no
 * https:// in front. A bare domain like that gets https:// added; anything else
 * is left exactly as typed, for safeLink (lib/promotions.ts) to accept or refuse.
 * Client-safe: used by the promotion form and by the server's input rules.
 */

const BARE_DOMAIN = /^(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}(?:[/?#].*)?$/i;

export function completeLink(raw: string): string {
  const v = raw.trim();
  return BARE_DOMAIN.test(v) ? `https://${v}` : v;
}
