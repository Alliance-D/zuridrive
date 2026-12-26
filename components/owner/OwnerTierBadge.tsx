/**
 * Top Owner / Rising Owner badge (lib/owner-score.ts), on car cards and the
 * car page. Labels are passed in so it works in server and client components.
 */
import { Award, TrendingUp } from "lucide-react";
import type { OwnerTier } from "@prisma/client";

export function OwnerTierBadge({
  tier,
  labels,
  className = "",
}: {
  tier: OwnerTier | null | undefined;
  labels: { top: string; rising: string };
  className?: string;
}) {
  if (tier !== "TOP" && tier !== "RISING") return null;
  const top = tier === "TOP";
  const Icon = top ? Award : TrendingUp;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold shadow-sm ${
        top ? "bg-brand text-white" : "bg-white text-brand"
      } ${className}`}
    >
      <Icon size={12} aria-hidden />
      {top ? labels.top : labels.rising}
    </span>
  );
}
