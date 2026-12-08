/**
 * lib/audit-log.ts — reading the admin audit log (AdminAction)
 *
 * The log is written by lib/admin-logger.ts and is append-only. This file
 * only groups entries for the audit page's filters, turns stored old/new
 * values into a short "before → after" line, and builds the CSV export.
 */

import type { AdminActionType } from "@prisma/client";

export const AUDIT_CATEGORIES = ["money", "settings", "users", "listings", "bookings", "content"] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

/** Which filter each action belongs to. Every action type is listed, so a new one fails typecheck until it's placed. */
const CATEGORY_OF: Record<AdminActionType, AuditCategory> = {
  USER_SUSPENDED: "users",
  USER_UNSUSPENDED: "users",
  OWNER_STRIKE_EXCUSED: "users",
  USER_DELETED: "users",
  USER_ROLE_CHANGED: "users",
  SUBADMIN_CREATED: "users",
  SUBADMIN_SUSPENDED: "users",
  SUBADMIN_DELETED: "users",
  SUBADMIN_ROLES_UPDATED: "users",
  CAR_APPROVED: "listings",
  CAR_FEATURED: "listings",
  CAR_UNFEATURED: "listings",
  CAR_SUSPENDED: "listings",
  CAR_DELETED: "listings",
  OWNER_LOCATION_APPROVED: "listings",
  OWNER_LOCATION_REJECTED: "listings",
  BOOKING_INTERVENED: "bookings",
  BOOKING_CANCELLED_BY_ADMIN: "bookings",
  DISPUTE_OPENED: "bookings",
  DISPUTE_RESOLVED: "bookings",
  DISPUTE_DISMISSED: "bookings",
  CONDITION_PHOTOS_LOCKED: "bookings",
  CONDITION_PHOTOS_UNLOCKED: "bookings",
  PAYMENT_CONFIRMED_MANUAL: "money",
  PAYMENT_REFUNDED: "money",
  PAYOUT_APPROVED: "money",
  PAYOUT_MARKED_PAID: "money",
  PAYOUT_FAILED: "money",
  PAYOUT_THRESHOLD_OVERRIDDEN: "money",
  DEPOSIT_RELEASED: "money",
  DEPOSIT_PARTIALLY_WITHHELD: "money",
  DEPOSIT_FULLY_WITHHELD: "money",
  RECONCILIATION_ALERT_ACKNOWLEDGED: "money",
  PLATFORM_SETTINGS_UPDATED: "settings",
  COMMISSION_RATE_UPDATED: "settings",
  SUBSCRIPTION_PLAN_UPDATED: "settings",
  SUBSCRIPTION_OVERRIDDEN: "settings",
  REVIEW_REMOVED: "content",
  SUPPORT_TICKET_UPDATED: "content",
  PROMOTION_UPDATED: "content",
  PROMO_CODE_UPDATED: "money",
  REFERRAL_UPDATED: "money",
  USER_VIEW_AS_STARTED: "users",
  USER_VIEW_AS_ACTING: "users",
  USER_VIEW_AS_ENDED: "users",
  SITE_CONTENT_UPDATED: "content",
};

export function categoryOf(action: AdminActionType): AuditCategory {
  return CATEGORY_OF[action];
}

export function actionsIn(category: AuditCategory): AdminActionType[] {
  return (Object.keys(CATEGORY_OF) as AdminActionType[]).filter((a) => CATEGORY_OF[a] === category);
}

/** SUBSCRIPTION_PLAN_UPDATED → "Subscription plan updated" */
export function actionName(action: AdminActionType): string {
  const s = action.toLowerCase().replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "creditExpiryDays" → "Credit expiry days" */
function humanKey(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "On" : "Off";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/**
 * The old and new value, where the entry stored them:
 *   settings: metadata { previous: {...}, next: {...} }  → "Credit expiry days: 30 → 45"
 *   plans:    metadata { changes: ["Pro booking fee %: 20 → 18"] }
 * Otherwise null, and the description says what happened.
 */
export function beforeAfter(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const m = metadata as Record<string, unknown>;

  if (Array.isArray(m.changes) && m.changes.every((c) => typeof c === "string")) {
    return m.changes.length ? (m.changes as string[]).join("; ") : null;
  }

  if (m.previous && m.next && typeof m.previous === "object" && typeof m.next === "object") {
    const prev = m.previous as Record<string, unknown>;
    const next = m.next as Record<string, unknown>;
    const lines = Object.keys(next)
      .filter((k) => k !== "updatedAt" && k !== "updatedById" && JSON.stringify(prev[k]) !== JSON.stringify(next[k]))
      .map((k) => `${humanKey(k)}: ${show(prev[k])} → ${show(next[k])}`);
    return lines.length ? lines.join("; ") : null;
  }

  return null;
}

/**
 * One CSV cell. Quotes per RFC 4180, and puts an apostrophe before text that
 * starts with = + - @ so a spreadsheet shows it rather than running it as a
 * formula: reasons and descriptions can contain text typed by anyone.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  // BOM so Excel reads UTF-8 correctly.
  return "\uFEFF" + [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
}
