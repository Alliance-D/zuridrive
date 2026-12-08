import { describe, it, expect } from "vitest";
import { createTranslator } from "next-intl";
import en from "@/messages/en.json";
import rw from "@/messages/rw.json";
import { AGREEMENT_VERSION, agreementSections, type AgreementFacts } from "@/lib/agreement-template";

const facts: AgreementFacts = {
  reference: "ZD-20270116-AB12",
  owner: { name: "Jean-Paul Nkurunziza", business: "Nyarutarama Motors Ltd", registration: "108 555 222" },
  renter: { name: "Aline Uwase" },
  car: { make: "Toyota", model: "RAV4", year: 2021, color: "Silver", seats: 5, transmission: "AUTOMATIC", fuelType: "PETROL", plate: "RAB 123 A" },
  trip: { start: "2027-01-16T10:00:00Z", end: "2027-01-19T10:00:00Z", days: 3, place: "Kigali Convention Centre", withDriver: true, scope: "OUTSIDE_CITY" },
  money: { currency: "RWF", rental: 150_000, driver: 30_000, delivery: 5_000, total: 185_000, bookingFee: 36_000, feeOnline: true, atPickup: 149_000, deposit: 100_000 },
  fuel: { type: "FULL_TO_FULL", refuelFee: 20_000 },
};

/** Renders every line in a language, failing on any missing message. */
function render(messages: Record<string, unknown>, locale: string, f = facts) {
  const strict = { onError: (e: Error) => { throw e; } };
  const t = createTranslator({ locale, messages, namespace: `agreement.${AGREEMENT_VERSION}` as never, ...strict }) as unknown as (
    k: string,
    v?: Record<string, string | number>,
  ) => string;
  const tEnum = createTranslator({ locale, messages, namespace: "enum" as never, ...strict }) as unknown as (k: string) => string;
  const sections = agreementSections(f, { clauses: "No smoking.", pdfName: "terms.pdf", pdfUrl: "https://x/terms.pdf" }, {
    t,
    tEnum,
    money: (n, c) => `${c} ${n}`,
    date: (iso) => iso.slice(0, 10),
    showPlate: true,
    acceptedAt: "2026-12-07T10:00:00Z",
    confirmedAt: "2026-12-08T10:00:00Z",
  });
  return [t("title"), t("intro", { reference: f.reference }), t("introDraft"), ...sections.flatMap((s) => [s.title, ...s.lines])].join("\n");
}

describe("the agreement template", () => {
  it("has every line in English and Kinyarwanda", () => {
    for (const [messages, locale] of [[en, "en"], [rw, "rw"]] as const) {
      const text = render(messages as unknown as Record<string, unknown>, locale);
      expect(text).toContain("RAB 123 A");
      expect(text).toContain("Nyarutarama Motors Ltd");
      expect(text).toContain("RWF 149000");
    }
    // Every fuel policy has its line.
    for (const type of ["SAME_LEVEL", "FREE_TANK", "OWNER_HANDLES"] as const) {
      render(en as unknown as Record<string, unknown>, "en", { ...facts, fuel: { type, refuelFee: null } });
      render(rw as unknown as Record<string, unknown>, "rw", { ...facts, fuel: { type, refuelFee: null } });
    }
  });

  it("states the money the way the booking does", () => {
    const text = render(en as unknown as Record<string, unknown>, "en");
    expect(text).toContain("Booking fee, paid to ZuriDrive when the request is sent: RWF 36000.");
    expect(text).toContain("Paid to the owner at pickup: RWF 149000");
    expect(text).toContain("Security deposit, paid to the owner at pickup: RWF 100000.");
    const unpaid = render(en as unknown as Record<string, unknown>, "en", { ...facts, money: { ...facts.money, feeOnline: false } });
    expect(unpaid).toContain("No booking fee is charged on this booking.");
  });
});
