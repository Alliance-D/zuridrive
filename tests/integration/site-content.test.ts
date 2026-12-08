/**
 * Site content: who may change the home page, what is kept, what goes back to
 * the built-in text, and what the home page then reads.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import type { Session } from "next-auth";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeAdmin, makeClient, makeSettings } from "../helpers/factories";
import { HOME_SECTIONS } from "@/lib/site-content";
import { builtInText } from "@/lib/site-content-defaults";

let currentSession: Partial<Session> | null = null;
vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => currentSession) }));

const { PATCH } = await import("@/app/api/admin/site-content/route");
const { loadHomeContent } = await import("@/lib/site-content");

const ORDER = [...HOME_SECTIONS];

function save(body: Record<string, unknown>) {
  return PATCH(
    new Request("http://test/api/admin/site-content", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: [], order: ORDER, hidden: [], faq: [], ...body }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any,
  );
}

async function signInAs(id: string) {
  currentSession = { user: { id } as Session["user"] };
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentSession = null;
});

afterAll(disconnect);

describe("who may change it", () => {
  it("Communications or Super Admin, nobody else", async () => {
    await signInAs((await makeClient()).id);
    expect((await save({})).status).toBe(403);

    const sub = await makeAdmin("SUB_ADMIN");
    await prisma.subAdminProfile.create({ data: { userId: sub.id, roleModules: ["FLEET_MANAGER"], createdById: sub.id } });
    await signInAs(sub.id);
    expect((await save({})).status).toBe(403);

    await prisma.subAdminProfile.update({ where: { userId: sub.id }, data: { roleModules: ["COMMUNICATIONS"] } });
    expect((await save({})).status).toBe(200);
  });
});

describe("text", () => {
  it("keeps a change per language, and the home page shows it", async () => {
    const admin = await makeAdmin();
    await signInAs(admin.id);
    const res = await save({ texts: [{ key: "heroTitle", locale: "rw", value: "  Imodoka nziza i Kigali  " }] });
    expect(res.status).toBe(200);

    expect((await loadHomeContent("rw")).text.heroTitle).toBe("Imodoka nziza i Kigali");
    expect((await loadHomeContent("en")).text.heroTitle).toBeUndefined();

    const log = await prisma.adminAction.findFirstOrThrow({ where: { actionType: "SITE_CONTENT_UPDATED" } });
    expect((log.metadata as { changes: string[] }).changes).toEqual([
      'Top of the page · Heading (Kinyarwanda): built-in text → "Imodoka nziza i Kigali"',
    ]);
  });

  it("goes back to the built-in text when emptied or set to it", async () => {
    await signInAs((await makeAdmin()).id);
    await save({ texts: [{ key: "carsSub", locale: "en", value: "Hand-picked cars." }, { key: "ownerTitle", locale: "en", value: "Earn more." }] });
    expect(await prisma.siteText.count()).toBe(2);

    await save({
      texts: [
        { key: "carsSub", locale: "en", value: "" },
        { key: "ownerTitle", locale: "en", value: builtInText("ownerTitle", "en") },
      ],
    });
    expect(await prisma.siteText.count()).toBe(0);
  });

  it("refuses keys that aren't editable, and text that is too long", async () => {
    await signInAs((await makeAdmin()).id);
    // hostedBy carries {name}; it is not on the editable list.
    expect((await save({ texts: [{ key: "hostedBy", locale: "en", value: "Hosted" }] })).status).toBe(400);
    expect((await save({ texts: [{ key: "heroTitle", locale: "fr", value: "Bonjour" }] })).status).toBe(400);
    expect((await save({ texts: [{ key: "heroTitle", locale: "en", value: "x".repeat(121) }] })).status).toBe(400);
    expect((await save({ texts: [{ key: "heroBody", locale: "en", value: "x".repeat(400) }] })).status).toBe(200);
  });

  it("logs nothing when nothing changed", async () => {
    await signInAs((await makeAdmin()).id);
    await save({ texts: [{ key: "heroTitle", locale: "en", value: builtInText("heroTitle", "en") }] });
    expect(await prisma.adminAction.count()).toBe(0);
  });
});

describe("sections and questions", () => {
  it("saves the order and hidden sections; the home page follows them", async () => {
    await signInAs((await makeAdmin()).id);
    const order = ["faq", "cars", "how", "audiences", "owner", "trust"];
    expect((await save({ order, hidden: ["trust", "how"] })).status).toBe(200);
    expect((await loadHomeContent("en")).sections).toEqual(["faq", "cars", "audiences", "owner"]);

    const log = await prisma.adminAction.findFirstOrThrow({ where: { actionType: "SITE_CONTENT_UPDATED" } });
    const changes = (log.metadata as { changes: string[] }).changes;
    expect(changes[0]).toMatch(/^Section order: Cars, .* → Questions, Cars,/);
    expect(changes).toContain("How it works: hidden");
  });

  it("needs every section once in the order", async () => {
    await signInAs((await makeAdmin()).id);
    expect((await save({ order: ["cars", "cars", "how", "audiences", "owner", "trust"] })).status).toBe(400);
    expect((await save({ order: ["cars", "how"] })).status).toBe(400);
  });

  it("shows the questions picked, up to six from the help centre", async () => {
    await signInAs((await makeAdmin()).id);
    expect((await save({ faq: ["q7", "q14"] })).status).toBe(200);
    expect((await loadHomeContent("en")).faq).toEqual(["q7", "q14"]);

    expect((await save({ faq: ["q999"] })).status).toBe(400);
    expect((await save({ faq: ["q1", "q2", "q3", "q4", "q5", "q6", "q7"] })).status).toBe(400);

    // Picking none, or exactly the built-in four, follows the built-in list.
    await save({ faq: ["q11", "q1", "q5", "q13"] });
    expect((await prisma.platformSetting.findFirstOrThrow()).homeFaq).toEqual([]);
  });
});
