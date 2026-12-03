/**
 * Test data for journeys that create real rows.
 *
 * Every name starts with "ZD TEST" so a person looking at the site — or an
 * admin cleaning up — can tell at a glance it is not a real listing. What a
 * run creates is written to <output>/run-state.json as it goes, so later specs
 * can reuse it and the cleanup spec knows exactly what to close.
 *
 * Phone numbers are random but well-formed Rwandan mobile numbers. Nothing is
 * sent to them while SMS is not configured; the cleanup spec closes the
 * accounts so nothing is sent later either.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomInt, randomBytes } from "node:crypto";

const OUTPUT = process.env.E2E_OUTPUT_DIR ?? ".e2e-output";
const STATE_FILE = join(OUTPUT, "run-state.json");

export const TEST_PREFIX = "ZD TEST";

export interface Account {
  name: string;
  phone: string; // as typed: 07XXXXXXXX
  password: string;
}

export interface RunState {
  startedAt: string;
  baseURL: string;
  owner?: Account;
  renter?: Account;
  carId?: string;
  carTitle?: string;
  bookingId?: string;
  bookingReference?: string;
  cleanedUp?: boolean;
}

export function newAccount(role: "Owner" | "Renter"): Account {
  // 078 is an MTN Rwanda prefix; seven random digits after it.
  const phone = `078${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
  return {
    name: `${TEST_PREFIX} ${role}`,
    phone,
    // Long and random: passes the policy and is never reused.
    password: `zd-${randomBytes(9).toString("base64url")}`,
  };
}

export function loadState(): RunState {
  if (!existsSync(STATE_FILE)) {
    return {
      startedAt: new Date().toISOString(),
      baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    };
  }
  return JSON.parse(readFileSync(STATE_FILE, "utf8")) as RunState;
}

export function saveState(patch: Partial<RunState>): RunState {
  const next = { ...loadState(), ...patch };
  mkdirSync(OUTPUT, { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(next, null, 2));
  return next;
}

/** Where a signed-in session is kept between steps of a journey. */
export function authFile(who: "owner" | "renter" | "admin"): string {
  return join(OUTPUT, `auth-${who}.json`);
}
