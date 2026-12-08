"use client";

/**
 * "How renting works" on the home page, with a switch between the renter's
 * four steps and the owner's. `text` holds any wording the admin changed in
 * Site content (lib/site-content.ts); everything else is the translation.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Search, MessageCircle, Camera, KeyRound, Car, ShieldCheck, Inbox, Wallet } from "lucide-react";

const STEPS = {
  renter: [
    { key: "r1", icon: Search },
    { key: "r2", icon: MessageCircle },
    { key: "r3", icon: Camera },
    { key: "r4", icon: KeyRound },
  ],
  owner: [
    { key: "o1", icon: Car },
    { key: "o2", icon: ShieldCheck },
    { key: "o3", icon: Inbox },
    { key: "o4", icon: Wallet },
  ],
} as const;

export default function HowItWorksTabs({ text = {} }: { text?: Record<string, string> }) {
  const tr = useTranslations("home");
  const t = (key: string) => text[key] ?? tr(key);
  const [side, setSide] = useState<"renter" | "owner">("renter");

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-bold leading-9 text-ink sm:text-[32px]">
            {side === "renter" ? t("howRentingWorks") : t("howListingWorks")}
          </h2>
          <p className="mt-1 text-base text-ink-soft">
            {side === "renter" ? t("howRentingSub") : t("howListingSub")}
          </p>
        </div>
        <div role="tablist" className="flex rounded-full border border-sand-dark bg-white p-1">
          {(["renter", "owner"] as const).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={side === s}
              onClick={() => setSide(s)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                side === s ? "bg-brand-wash text-brand" : "text-ink-soft hover:text-ink"
              }`}
            >
              {s === "renter" ? t("imRenting") : t("iOwnACar")}
            </button>
          ))}
        </div>
      </div>

      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS[side].map(({ key, icon: Icon }, i) => (
          <li key={key} className="relative rounded-[1.25rem] border border-sand-dark bg-white p-5">
            <span className="absolute right-5 top-4 font-display text-3xl font-bold text-sand-dark" aria-hidden>
              {i + 1}
            </span>
            <span className="mb-5 flex h-10 w-10 items-center justify-center rounded-full bg-brand-wash text-brand">
              <Icon size={18} aria-hidden />
            </span>
            <h3 className="mb-1.5 text-base font-bold text-ink">{t(`${key}Title`)}</h3>
            <p className="text-sm leading-5 text-ink-soft">{t(`${key}Body`)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
