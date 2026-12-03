/**
 * Page audit — what every page visit records, whichever journey it is part of.
 *
 *   • console errors and uncaught exceptions
 *   • requests that failed or answered 4xx/5xx
 *   • accessibility violations (axe, WCAG 2.1 A and AA)
 *   • a full-page screenshot
 *
 * Findings are written to <output>/findings/*.json and gathered into the
 * report afterwards. A page with problems does not stop the journey: the point
 * of a run is to see everything that is wrong, not the first thing.
 */

import { test, type Page, type TestInfo } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUTPUT = process.env.E2E_OUTPUT_DIR ?? ".e2e-output";

export interface PageFindings {
  name: string;
  url: string;
  project: string;
  screenshot: string;
  consoleErrors: string[];
  failedRequests: string[];
  accessibility: {
    id: string;
    impact: string | null | undefined;
    help: string;
    nodes: number;
    example: string;
  }[];
}

/**
 * Start listening before navigation, so errors thrown while the page loads are
 * caught. Call the returned function once the page is in the state to record.
 */
export function watch(page: Page) {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 500));
  });
  page.on("pageerror", (err) => consoleErrors.push(`Uncaught: ${err.message}`.slice(0, 500)));
  page.on("requestfailed", (req) => {
    const failure = req.failure()?.errorText ?? "";
    // Navigating away cancels in-flight requests; that is not a defect.
    if (failure.includes("ERR_ABORTED")) return;
    failedRequests.push(`${req.method()} ${req.url()} — ${failure}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.request().method()} ${res.url()} — HTTP ${res.status()}`);
    }
  });

  return async function record(name: string, testInfo: TestInfo): Promise<PageFindings> {
    return test.step(`audit: ${name}`, async () => {
      await page.waitForLoadState("networkidle").catch(() => {});
      const project = testInfo.project.name;
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

      const shotDir = join(OUTPUT, "shots", project);
      mkdirSync(shotDir, { recursive: true });
      const screenshot = join(shotDir, `${slug}.png`);
      await page.screenshot({ path: screenshot, fullPage: true });

      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      const findings: PageFindings = {
        name,
        url: page.url(),
        project,
        screenshot,
        consoleErrors: [...new Set(consoleErrors)],
        failedRequests: [...new Set(failedRequests)],
        accessibility: axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.length,
          example: v.nodes[0]?.html.slice(0, 200) ?? "",
        })),
      };

      const findingsDir = join(OUTPUT, "findings");
      mkdirSync(findingsDir, { recursive: true });
      writeFileSync(join(findingsDir, `${project}--${slug}.json`), JSON.stringify(findings, null, 2));
      await testInfo.attach(name, { path: screenshot, contentType: "image/png" });

      // Reset for the next page in the same journey.
      consoleErrors.length = 0;
      failedRequests.length = 0;
      return findings;
    });
  };
}
