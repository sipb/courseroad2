import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { cy, mockFireroad, seedReturningVisitor } from "./support/app";

/** A returning logged-in student's reads start in parallel from main.ts,
 *  and boot sync uses each instead of sending its own. */

const VERIFY_DELAY_MS = 1000;
const ROADS_DELAY_MS = 500;

async function seedLogin(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const entry = (v: unknown) => JSON.stringify({ v, e: 0 });
    localStorage.setItem(
      "accessInfo",
      entry({ access_token: "token", academic_id: "student@mit.edu" }),
    );
    localStorage.setItem("hasLoggedIn", entry("true"));
  });
}

interface Timeline {
  /** Requests sent, by FireRoad path ("/sync/roads/?id=100" for a road). */
  sent: Map<string, number[]>;
  verifyAnsweredAt?: number;
  roadsAnsweredAt?: number;
}

/** Verify and the list answer late: unprefetched, the list waits for
 *  verify and the road for the list. */
async function mockLoggedIn(
  context: BrowserContext,
  page: Page,
): Promise<Timeline> {
  const timeline: Timeline = { sent: new Map() };
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname !== "fireroad.mit.edu") {
      return;
    }
    const key = url.pathname + url.search;
    timeline.sent.set(key, [...(timeline.sent.get(key) ?? []), Date.now()]);
  });
  // Newer routes run first; unmatched requests fall through to mockFireroad.
  await context.route("https://fireroad.mit.edu/**", async (route) => {
    const url = new URL(route.request().url());
    const ok = (json: object) =>
      route.fulfill({ json: { success: true, ...json } });
    switch (url.pathname + url.search) {
      case "/verify/":
        await new Promise((resolve) => setTimeout(resolve, VERIFY_DELAY_MS));
        timeline.verifyAnsweredAt = Date.now();
        return ok({ current_semester: 1 });
      case "/sync/roads/":
        await new Promise((resolve) => setTimeout(resolve, ROADS_DELAY_MS));
        timeline.roadsAnsweredAt = Date.now();
        return ok({
          files: {
            "100": {
              name: "Cloud road",
              agent: "",
              changed: "2026-08-01T00:00:00.000Z",
            },
          },
        });
      case "/sync/roads/?id=100":
        return ok({
          file: {
            name: "Cloud road",
            agent: "",
            changed: "2026-08-01T00:00:00.000Z",
            downloaded: "2026-08-01T00:00:00.000Z",
            contents: {
              coursesOfStudy: ["girs"],
              selectedSubjects: [
                {
                  subject_id: "8.01",
                  title: "8.01",
                  semester: 1,
                  units: 12,
                  overrideWarnings: false,
                },
              ],
              progressOverrides: {},
              progressAssertions: {},
            },
          },
        });
      case "/prefs/notes/":
        return ok({ notes: {} });
      case "/prefs/favorites/":
        return ok({ favorites: [] });
      case "/set_semester/":
      case "/sync/sync_road/":
        return ok({ result: "no_change" });
      default:
        return route.fallback();
    }
  });
  return timeline;
}

/** Only the prefetch sends the list before verify answers. */
function expectListPrefetched(timeline: Timeline): void {
  const listSentAt = timeline.sent.get("/sync/roads/")![0];
  expect(listSentAt).toBeLessThan(timeline.verifyAnsweredAt!);
}

async function openLoggedIn(
  context: BrowserContext,
  page: Page,
  path: string,
): Promise<{ timeline: Timeline; errors: string[] }> {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLogin(context);
  const timeline = await mockLoggedIn(context, page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(path);
  await expect(cy(page, "classInSemester1_8_01")).toBeVisible();
  await expect(cy(page, "roadSwitcher")).toContainText("Cloud road");
  return { timeline, errors };
}

const READS = [
  "/verify/",
  "/sync/roads/",
  "/sync/roads/?id=100",
  "/prefs/notes/",
  "/prefs/favorites/",
];

test("a road in the URL is fetched alongside the road list, each read once", async ({
  context,
  page,
}) => {
  const { timeline, errors } = await openLoggedIn(context, page, "/road/100");

  for (const path of READS) {
    expect(timeline.sent.get(path)?.length, path).toBe(1);
  }
  expectListPrefetched(timeline);
  const roadSentAt = timeline.sent.get("/sync/roads/?id=100")![0];
  expect(roadSentAt).toBeLessThan(timeline.roadsAnsweredAt!);
  await expect(page).toHaveURL(/\/road\/100/);
  expect(errors).toEqual([]);
});

test("from the bare URL, the road waits for the list and is still read once", async ({
  context,
  page,
}) => {
  const { timeline, errors } = await openLoggedIn(context, page, "/");

  for (const path of READS) {
    expect(timeline.sent.get(path)?.length, path).toBe(1);
  }
  // "/" is the app's own route, so the reads are still prefetched...
  expectListPrefetched(timeline);
  // ...but with no road in the URL, boot sync asks once the list is in.
  const roadSentAt = timeline.sent.get("/sync/roads/?id=100")![0];
  expect(roadSentAt).toBeGreaterThanOrEqual(timeline.roadsAnsweredAt!);
  expect(errors).toEqual([]);
});

test("an unknown path, redirected to the road page, is prefetched too", async ({
  context,
  page,
}) => {
  const { timeline, errors } = await openLoggedIn(
    context,
    page,
    "/no-such-page",
  );

  expectListPrefetched(timeline);
  for (const path of READS) {
    expect(timeline.sent.get(path)?.length, path).toBe(1);
  }
  expect(errors).toEqual([]);
});

test("the styleguide is not in the production build", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);

  await page.goto("/styleguide");
  await expect(page).toHaveURL(/\/road/);
  await expect(page.locator(".styleguide")).toHaveCount(0);
});
