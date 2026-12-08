import { describe, it, expect } from "vitest";
import { HOME_FIELDS, resolveSectionOrder } from "@/lib/site-content-fields";
import en from "@/messages/en.json";
import rw from "@/messages/rw.json";

describe("resolveSectionOrder", () => {
  it("drops unknown and repeated names, and puts a missing section back in its built-in place", () => {
    expect(resolveSectionOrder([])).toEqual(["cars", "audiences", "how", "owner", "trust", "faq"]);
    expect(resolveSectionOrder(["faq", "cars", "old", "faq", "trust", "owner", "how"])).toEqual([
      "faq", "cars", "audiences", "trust", "owner", "how",
    ]);
  });
});

describe("editable home text", () => {
  const keys = HOME_FIELDS.flatMap((s) => s.fields.map((f) => f.key));

  it("exists in both languages, without placeholders that a saved value would lose", () => {
    for (const k of keys) {
      for (const m of [en.home, rw.home] as Record<string, string>[]) {
        expect(m[k], k).toBeTypeOf("string");
        expect(m[k], k).not.toMatch(/[{<]/);
      }
    }
    expect(new Set(keys).size).toBe(keys.length);
  });
});
