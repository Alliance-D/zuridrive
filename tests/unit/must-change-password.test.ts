/**
 * An account given a temporary password by an admin is held on
 * /change-password until it chooses its own: every other page redirects
 * there, and the API refuses its changes except the password itself.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

let token: Record<string, unknown> | null = null;

vi.mock("next-intl/middleware", () => ({ default: () => () => new Response("page") }));
vi.mock("next-auth/jwt", () => ({ getToken: vi.fn(async () => token) }));

const { default: middleware } = await import("@/middleware");

function request(path: string, method = "GET") {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: { cookie: "next-auth.session-token=abc" },
  });
}

beforeEach(() => {
  token = null;
});

describe("temporary password", () => {
  it("sends every page to /change-password, keeping the language", async () => {
    token = { mustChangePassword: true };
    const res = await middleware(request("/rw/dashboard"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/rw/change-password");

    const bare = await middleware(request("/cars"));
    expect(bare.headers.get("location")).toBe("http://localhost/en/change-password");
  });

  it("lets the change-password page itself load", async () => {
    token = { mustChangePassword: true };
    const res = await middleware(request("/en/change-password"));
    expect(await res.text()).toBe("page");
  });

  it("refuses API changes other than the password and sign-in", async () => {
    token = { mustChangePassword: true };
    expect((await middleware(request("/api/bookings", "POST"))).status).toBe(403);
    expect((await middleware(request("/api/me/password", "PUT"))).status).toBe(200);
    expect((await middleware(request("/api/auth/callback/phone-password", "POST"))).status).toBe(200);
  });

  it("leaves everyone else alone", async () => {
    token = { mustChangePassword: false };
    expect(await (await middleware(request("/en/dashboard"))).text()).toBe("page");
    expect((await middleware(request("/api/bookings", "POST"))).status).toBe(200);
  });
});
