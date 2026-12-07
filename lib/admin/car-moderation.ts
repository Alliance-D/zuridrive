/**
 * The moderation buttons for a car, by status.
 *
 * Shared by the Fleet list and the single-listing page. The listing page used
 * to build its own list, posting to /api/admin/fleet/<id> (which does not
 * exist) with an "unsuspend" action the API does not know, so every button on
 * it failed with "Network problem". One list, one endpoint.
 */

import type { CarStatus } from "@prisma/client";

/** Where every car moderation action is posted. */
export const carModerationEndpoint = (carId: string) => `/api/admin/cars/${carId}`;

// The translator is passed in: this is a module-level function, so it has no
// hook context and no request locale of its own.
export function carModerationActions(
  status: CarStatus,
  /** The admin's own pick (Car.featuredByAdmin), not whether it shows right now. */
  isFeatured: boolean,
  t: (key: string) => string,
) {
  if (status === "PENDING_APPROVAL") {
    return [
      { id: "approve", label: t("approve"), tone: "primary" as const },
      {
        id: "reject",
        label: t("reject"),
        tone: "danger" as const,
        needsReason: true,
        reasonPlaceholder: t("rejectReason"),
      },
    ];
  }

  if (status === "LIVE") {
    return [
      isFeatured
        ? { id: "unfeature", label: t("unfeature") }
        : { id: "feature", label: t("feature") },
      {
        id: "suspend",
        label: t("suspend"),
        tone: "danger" as const,
        needsReason: true,
        reasonPlaceholder: t("suspendCarReason"),
        warning: t("suspendCarWarning"),
      },
    ];
  }

  if (status === "SUSPENDED") {
    return [
      { id: "reinstate", label: t("reinstate"), tone: "primary" as const },
    ];
  }

  // DRAFT — the owner is still editing; nothing to moderate.
  return [];
}
