/**
 * When the renter and the owner get each other's phone number.
 *
 * Only once the owner has accepted. Before that, a renter who could see the
 * number could cancel and arrange the trip directly, which is exactly what the
 * booking fee being kept after acceptance is there to stop (see the help page,
 * "Why isn't the fee returned after the owner accepts?"). So the number is not
 * sent to the browser at all until then, not merely hidden.
 */

const SHARED = new Set(["CONFIRMED", "ACTIVE", "COMPLETED", "DISPUTED"]);

export function contactShared(status: string): boolean {
  return SHARED.has(status);
}
