// =============================================================================
// ZuriDrive — Promotions
//
// ZuriDrive's own announcements: a banner under the navigation, cards on the
// home page, or a popup that each person sees once. Never third-party ads.
//
// Which ones show is decided on the server for each request, from the page,
// the visitor (signed out, renter or owner) and the dates. A signed-in person
// who closes a popup never sees it again on any device (PromotionDismissal);
// a visitor who isn't signed in is remembered in the browser.
// =============================================================================

import type { Promotion, PromotionAudience, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";

/** Pages a banner or popup can be put on. */
export const PROMOTION_PAGES = ["home", "cars", "car", "owners"] as const;
export type PromotionPage = (typeof PROMOTION_PAGES)[number];

/** Most home cards shown at once. */
export const HOME_CARDS_MAX = 2;

/** A promotion as the site shows it, in one language. */
export interface ShownPromotion {
  id: string;
  title: string;
  body: string | null;
  cta: string | null;
  href: string | null;
  imageUrl: string | null;
  promoCode: string | null;
}

/**
 * A link is either a path on this site ("/cars?type=SUV") or a full https
 * address. Anything else (javascript:, data:, "//elsewhere") is refused.
 */
export function safeLink(raw: string | null | undefined): string | null {
  const v = raw?.trim();
  if (!v) return null;
  if (v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")) return v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Which audiences a visitor belongs to. */
export function audiencesFor(role: UserRole | null): PromotionAudience[] {
  if (!role) return ["EVERYONE", "SIGNED_OUT"];
  if (role === "OWNER") return ["EVERYONE", "OWNERS"];
  if (role === "CLIENT") return ["EVERYONE", "RENTERS"];
  return ["EVERYONE"]; // Admins see what everyone sees.
}

export function localize(p: Promotion, locale: string): ShownPromotion {
  const rw = locale === "rw";
  return {
    id: p.id,
    title: (rw && p.titleRw) || p.titleEn,
    body: (rw ? p.bodyRw || p.bodyEn : p.bodyEn) ?? null,
    cta: (rw ? p.ctaRw || p.ctaEn : p.ctaEn) ?? null,
    href: safeLink(p.linkUrl),
    imageUrl: p.imageUrl,
    promoCode: p.promoCode,
  };
}

/** Running now: switched on, started, not ended. */
export function liveWhere(now: Date) {
  return {
    isActive: true,
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gt: now } }],
  };
}

/**
 * What to show on one page for one visitor: at most one banner, one popup
 * (one they haven't closed) and, on the home page, a few cards. Newest first.
 */
export async function promotionsFor(opts: {
  page: PromotionPage;
  locale: string;
  user: { id: string; role: UserRole } | null;
  now?: Date;
}): Promise<{ banner: ShownPromotion | null; popup: ShownPromotion | null; cards: ShownPromotion[] }> {
  const now = opts.now ?? new Date();
  try {
    const rows = await prisma.promotion.findMany({
      where: {
        ...liveWhere(now),
        audience: { in: audiencesFor(opts.user?.role ?? null) },
      },
      orderBy: { startsAt: "desc" },
      take: 50,
      include: opts.user
        ? { dismissals: { where: { userId: opts.user.id }, select: { userId: true } } }
        : undefined,
    });

    // Owner promotions can go to Top Owners first (lib/owner-score.ts).
    const isTopOwner =
      opts.user?.role === "OWNER" &&
      rows.some((p) => p.topOwnersFirstUntil && p.topOwnersFirstUntil > now) &&
      (await prisma.carOwnerProfile.findUnique({
        where: { userId: opts.user.id },
        select: { tier: true },
      }))?.tier === "TOP";
    const reachable = (p: Promotion) => !p.topOwnersFirstUntil || p.topOwnersFirstUntil <= now || isTopOwner;
    const onPage = (p: Promotion) =>
      reachable(p) && (p.pages.length === 0 || p.pages.includes(opts.page));
    const banner = rows.find((p) => p.placement === "BANNER" && onPage(p));
    const popup = rows.find(
      (p) =>
        p.placement === "POPUP" &&
        onPage(p) &&
        !("dismissals" in p && Array.isArray(p.dismissals) && p.dismissals.length > 0),
    );
    const cards =
      opts.page === "home"
        ? rows.filter((p) => p.placement === "HOME_CARD" && reachable(p)).slice(0, HOME_CARDS_MAX)
        : [];

    return {
      banner: banner ? localize(banner, opts.locale) : null,
      popup: popup ? localize(popup, opts.locale) : null,
      cards: cards.map((c) => localize(c, opts.locale)),
    };
  } catch (error) {
    // A promotion is never worth breaking the page for.
    console.error("[promotions] load failed:", error);
    return { banner: null, popup: null, cards: [] };
  }
}
