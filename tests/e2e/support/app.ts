import type { BrowserContext, Locator, Page } from "@playwright/test";
import catalog from "../fixtures/catalog.json" with { type: "json" };
import reqlist from "../fixtures/reqlist.json" with { type: "json" };
import progress from "../fixtures/progress.json" with { type: "json" };

/** Locator for a data-cy hook. */
export function cy(page: Page, name: string): Locator {
  return page.locator(`[data-cy="${name}"]`);
}

/** The current term, class year and past terms all come from the clock
 *  (lib/offering.ts). A fall date: Fall '26 is current, IAP '27 next. */
const E2E_NOW = new Date("2026-10-01T12:00:00");

/**
 * Fixtures for FireRoad, analytics dropped, the clock started at E2E_NOW.
 * The clock keeps running: frozen time (setFixedTime) stalls throttles.
 */
export async function mockFireroad(context: BrowserContext): Promise<void> {
  await context.clock.install({ time: E2E_NOW });
  await context.route("https://fireroad.mit.edu/**", (route) => {
    const url = route.request().url();
    if (url.includes("/courses/all")) {
      return route.fulfill({ json: catalog });
    }
    if (url.includes("/requirements/list_reqs/")) {
      return route.fulfill({ json: reqlist });
    }
    if (url.includes("/requirements/progress/")) {
      return route.fulfill({ json: progress });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await context.route("https://analytics.mit.edu/**", (route) => route.abort());
}

/**
 * A returning, consented, onboarded visitor's storage, in the {v, e}
 * envelope. versionNumber must match APP_VERSION or boot wipes it.
 */
export async function seedReturningVisitor(
  context: BrowserContext,
): Promise<void> {
  await context.addInitScript(() => {
    const entry = (v: unknown) => JSON.stringify({ v, e: 0 });
    localStorage.setItem("dismissedCookies", entry("true"));
    localStorage.setItem("versionNumber", entry("1.0.0"));
    localStorage.setItem("hasOnboarded", entry("true"));
    localStorage.setItem("seenSettingsNotice", entry(true));
  });
}

/**
 * Pre-seed logged-out roads in the appStorage entry envelope, the same
 * map the app's own saveLocal writes under "newRoads". Subjects use the
 * shared catalog fixture's ids.
 */
export async function seedLocalRoads(
  context: BrowserContext,
  roads: Record<
    string,
    {
      name: string;
      coursesOfStudy: string[];
      subjects: { subject_id: string; semester: number }[];
    }
  >,
): Promise<void> {
  await context.addInitScript((roadsIn: typeof roads) => {
    const map: Record<string, unknown> = {};
    for (const [id, road] of Object.entries(roadsIn)) {
      map[id] = {
        downloaded: "2026-08-01T00:00:00.000Z",
        changed: "2026-08-01T00:00:00.000Z",
        name: road.name,
        agent: "",
        contents: {
          coursesOfStudy: road.coursesOfStudy,
          selectedSubjects: road.subjects.map((s) => ({
            subject_id: s.subject_id,
            title: s.subject_id,
            semester: s.semester,
            units: 12,
            overrideWarnings: false,
          })),
          progressOverrides: {},
          progressAssertions: {},
        },
      };
    }
    localStorage.setItem("newRoads", JSON.stringify({ v: map, e: 0 }));
  }, roads);
}

export async function openSettings(page: Page): Promise<void> {
  await cy(page, "settingsButton").click();
}

/** Opens the palette (the header field, or a phone's bottom-bar Add) and
 *  types a query. */
export async function searchPalette(page: Page, query: string): Promise<void> {
  await page
    .locator("#searchInputTF:visible, .mobile-tab.search-tab:visible")
    .first()
    .click();
  await page.locator(".palette-input").fill(query);
}

/** Searches and clicks the result titled `title`, which arms
 *  click-to-place. */
export async function pickFromPalette(
  page: Page,
  query: string,
  title: string,
): Promise<void> {
  await searchPalette(page, query);
  await page
    .locator(".palette")
    .getByText(title, { exact: true })
    .first()
    .click();
}

/** Standard setup: mocked network + returning visitor, app loaded. */
export async function openApp(
  context: BrowserContext,
  page: Page,
): Promise<void> {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await page.goto("/");
  await cy(page, "roadSwitcher").waitFor();
  // The canvas is across a router-view boundary from the switcher.
  await page.locator("#canvasScroll").waitFor();
}
