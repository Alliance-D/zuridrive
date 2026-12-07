import { describe, it, expect } from "vitest";
import { firstName, makeReferralCode, normalizeReferralCode, phoneKey, sharesNumber } from "@/lib/referrals";

describe("referral codes", () => {
  it("are six characters with nothing easy to misread", () => {
    for (let i = 0; i < 200; i++) expect(makeReferralCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
  it("are read case- and space-insensitively", () => {
    expect(normalizeReferralCode(" k7m-q2p ")).toBe("K7MQ2P");
    expect(normalizeReferralCode(undefined)).toBe("");
  });
});

describe("same person on both sides", () => {
  it("compares numbers however they were typed", () => {
    expect(phoneKey("+250 788 123 456")).toBe(phoneKey("0788123456"));
    expect(phoneKey("12")).toBeNull();
    expect(sharesNumber(["+250788123456", null], ["0788 123 456"])).toBe(true);
    expect(sharesNumber(["+250788123456"], ["+250788123457", undefined])).toBe(false);
  });
});

describe("firstName", () => {
  it("shows friends no more than a first name", () => {
    expect(firstName("Aline Uwase")).toBe("Aline");
    expect(firstName(null)).toBe("");
  });
});
