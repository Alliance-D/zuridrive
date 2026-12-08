import { describe, it, expect } from "vitest";
import { completeLink } from "@/lib/promotion-link";
import { PromotionInput } from "@/lib/admin/promotion-input";

describe("promotion links", () => {
  it("adds https:// to a bare domain", () => {
    expect(completeLink("rsog.org.rw")).toBe("https://rsog.org.rw");
    expect(completeLink(" www.example.com/events?x=1 ")).toBe("https://www.example.com/events?x=1");
  });

  it("leaves everything else as typed", () => {
    for (const v of ["/cars", "https://rsog.org.rw", "http://rsog.org.rw", "javascript:alert(1)", "cars", "//evil.com"]) {
      expect(completeLink(v)).toBe(v.trim());
    }
  });

  it("is accepted by the server once completed", () => {
    const r = PromotionInput.safeParse({
      name: "RSOG", placement: "HOME_CARD", audience: "EVERYONE", titleEn: "Visit", titleRw: "Sura",
      linkUrl: "rsog.org.rw", startsAt: "2026-12-08T00:00:00+02:00",
    });
    expect(r.success && r.data.linkUrl).toBe("https://rsog.org.rw");
  });
});
