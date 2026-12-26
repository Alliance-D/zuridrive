// =============================================================================
// What an admin may save for a promotion or a promo code. Shared by the
// create and update routes, so both apply exactly the same rules.
// =============================================================================

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { PROMOTION_PAGES, safeLink } from "@/lib/promotions";
import { normalizeCode } from "@/lib/promo";
import { completeLink } from "@/lib/promotion-link";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const date = z.string().datetime({ offset: true }).transform((v) => new Date(v));

export const PromotionInput = z
  .object({
    name: z.string().trim().min(1, "Give it a name.").max(80),
    placement: z.enum(["BANNER", "HOME_CARD", "POPUP"]),
    audience: z.enum(["EVERYONE", "SIGNED_OUT", "RENTERS", "OWNERS"]),
    pages: z.array(z.enum(PROMOTION_PAGES)).max(PROMOTION_PAGES.length).default([]),
    titleEn: z.string().trim().min(1, "Write the title in English.").max(90),
    titleRw: z.string().trim().min(1, "Write the title in Kinyarwanda.").max(90),
    bodyEn: optionalText(240),
    bodyRw: optionalText(240),
    ctaEn: optionalText(30),
    ctaRw: optionalText(30),
    linkUrl: optionalText(500)
      .transform((v) => (v ? completeLink(v) : null))
      .refine((v) => v === null || safeLink(v) !== null, {
      message: 'The link must be a page on this site, like "/cars", or start with https://.',
    }),
    imageUrl: optionalText(500).refine((v) => v === null || v.startsWith("https://"), {
      message: "The image must be an https address.",
    }),
    promoCode: optionalText(40).transform((v) => (v ? normalizeCode(v) : null)),
    startsAt: date,
    endsAt: date.nullable().optional().transform((v) => v ?? null),
    isActive: z.boolean().default(true),
    // Owner promotions only: Top Owners (lib/owner-score.ts) see it this many
    // days before every other owner. Stored as a date, topOwnersFirstUntil.
    topOwnersFirstDays: z.number().int().min(0).max(30).default(0),
  })
  .refine((p) => !p.endsAt || p.endsAt > p.startsAt, {
    message: "The end date must be after the start date.",
    path: ["endsAt"],
  })
  .transform(({ topOwnersFirstDays, ...p }) => ({
    ...p,
    pages: p.placement === "HOME_CARD" ? [] : p.pages,
    topOwnersFirstUntil:
      p.audience === "OWNERS" && topOwnersFirstDays > 0
        ? new Date(p.startsAt.getTime() + topOwnersFirstDays * 24 * 60 * 60 * 1000)
        : null,
  }));

export type PromotionInput = z.infer<typeof PromotionInput>;

export const PromoCodeInput = z
  .object({
    code: z
      .string()
      .transform(normalizeCode)
      .refine((v) => v.length >= 3 && v.length <= 20, "Use 3 to 20 letters or digits."),
    description: optionalText(120),
    discountType: z.enum(["PERCENT", "FIXED"]),
    discountValue: z.number().int().min(1, "The discount must be more than 0."),
    maxDiscount: z.number().int().min(1).nullable().optional().transform((v) => v ?? null),
    currency: z.string().trim().length(3).transform((v) => v.toUpperCase()).default("RWF"),
    maxUses: z.number().int().min(1).nullable().optional().transform((v) => v ?? null),
    perUserLimit: z.number().int().min(1).max(100).default(1),
    firstBookingOnly: z.boolean().default(false),
    startsAt: date,
    endsAt: date.nullable().optional().transform((v) => v ?? null),
    isActive: z.boolean().default(true),
  })
  .refine((c) => c.discountType !== "PERCENT" || c.discountValue <= 100, {
    message: "A percentage can't be more than 100.",
    path: ["discountValue"],
  })
  .refine((c) => !c.endsAt || c.endsAt > c.startsAt, {
    message: "The end date must be after the start date.",
    path: ["endsAt"],
  });

export type PromoCodeInput = z.infer<typeof PromoCodeInput>;

/** The fields that changed, as { previous, next } for the audit log. */
export function changes<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const previous: Record<string, Prisma.InputJsonValue | null> = {};
  const next: Record<string, Prisma.InputJsonValue | null> = {};
  for (const key of Object.keys(after)) {
    const a = before[key];
    const b = after[key];
    const same =
      a instanceof Date && b instanceof Date
        ? a.getTime() === b.getTime()
        : JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    if (!same) {
      previous[key] = a instanceof Date ? a.toISOString() : ((a ?? null) as Prisma.InputJsonValue | null);
      next[key] = b instanceof Date ? b.toISOString() : ((b ?? null) as Prisma.InputJsonValue | null);
    }
  }
  return { previous, next, changed: Object.keys(next) };
}
