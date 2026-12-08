/**
 * The admin history and the audit log name each action in the page's
 * language (messages enum.adminAction). A new AdminActionType without a name
 * would show as an English guess on the Kinyarwanda site; this catches it.
 */

import { describe, it, expect } from "vitest";
import { AdminActionType } from "@prisma/client";
import en from "@/messages/en.json";
import rw from "@/messages/rw.json";

describe("admin action names", () => {
  it("has a name for every action, in English and Kinyarwanda", () => {
    const actions = Object.values(AdminActionType);
    for (const [messages, locale] of [[en, "en"], [rw, "rw"]] as const) {
      const names = (messages.enum as Record<string, Record<string, string>>).adminAction;
      expect(Object.keys(names).sort(), locale).toEqual([...actions].sort());
      for (const a of actions) expect(names[a].trim(), `${locale} ${a}`).not.toBe("");
    }
  });
});
