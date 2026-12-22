import { describe, it, expect } from "vitest";
import { viewAsRefusal } from "@/lib/view-as-rules";

describe("viewAsRefusal", () => {
  it("lets reads through in any mode", () => {
    expect(viewAsRefusal("GET", "/api/bookings", "VIEW")).toBeNull();
    expect(viewAsRefusal("HEAD", "/api/me", "VIEW")).toBeNull();
  });

  it("refuses every change while view only, except ending the view and the session", () => {
    expect(viewAsRefusal("POST", "/api/bookings", "VIEW")).toBe("viewOnly");
    expect(viewAsRefusal("PATCH", "/api/notifications/read", "VIEW")).toBe("viewOnly");
    expect(viewAsRefusal("POST", "/api/admin/view-as/end", "VIEW")).toBeNull();
    expect(viewAsRefusal("POST", "/api/auth/session", "VIEW")).toBeNull();
    expect(viewAsRefusal("POST", "/api/auth/signout", "VIEW")).toBeNull();
  });

  it("keeps the never-allowed list off even when acting", () => {
    expect(viewAsRefusal("POST", "/api/bookings", "ACT")).toBeNull();
    expect(viewAsRefusal("PUT", "/api/me/password", "ACT")).toBe("never");
    expect(viewAsRefusal("DELETE", "/api/me", "ACT")).toBe("never");
    expect(viewAsRefusal("POST", "/api/bookings/b1/payment", "ACT")).toBe("never");
    expect(viewAsRefusal("POST", "/api/auth/reset-password", "ACT")).toBe("never");
    expect(viewAsRefusal("POST", "/api/me/phone", "ACT")).toBe("never");
    expect(viewAsRefusal("POST", "/api/auth/callback/phone-password", "ACT")).toBe("never");
  });
});
