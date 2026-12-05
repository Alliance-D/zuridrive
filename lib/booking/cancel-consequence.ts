/**
 * What cancelling a booking right now would do to its booking fee, so the
 * cancel button can say so before anyone confirms. Mirrors the rules in
 * app/api/bookings/[id]/cancel/route.ts.
 */

export type CancelConsequence =
  /** Nothing was charged, so nothing changes hands. */
  | "none"
  /** The fee becomes credit for the renter. */
  | "feeToCredit"
  /** The renter cancels after the owner accepted: the fee is kept. */
  | "feeKept"
  /** The owner cancels a trip they accepted: a strike, and the renter gets credit. */
  | "strike";

export function cancelConsequence(
  status: string,
  role: "CLIENT" | "OWNER",
  feeCollected: boolean,
): CancelConsequence {
  const accepted = status === "CONFIRMED";
  if (role === "OWNER") return accepted ? "strike" : feeCollected ? "feeToCredit" : "none";
  if (!feeCollected || status === "PENDING_PAYMENT") return "none";
  return accepted ? "feeKept" : "feeToCredit";
}
