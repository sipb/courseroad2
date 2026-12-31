import { expect, test } from "@playwright/test";
import {
  cy,
  mockFireroad,
  seedLocalRoads,
  seedReturningVisitor,
} from "./support/app";

test("first visit: consent, onboarding, then the shell", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await page.goto("/");

  // A fresh, logged-out visitor is asked for their year on the road
  // itself; the shell is already there, and Not now is always in reach.
  await expect(cy(page, "yearPrompt")).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(cy(page, "yearPrompt")).toHaveCount(0);

  // The consent banner is the only thing that grants storage.
  await cy(page, "acceptCookies").click();

  await expect(cy(page, "roadSwitcher")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Pick your programs|Add a program/ }),
  ).toBeVisible();
  await expect(page.locator('[data-cy$="__semester_1"]')).toBeVisible();
});

test("skipping onboarding sticks across reloads, consent answered or not", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await page.goto("/");
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(cy(page, "roadSwitcher")).toBeVisible();

  // First reload with the consent banner still unanswered: the dismissal
  // must not depend on it.
  await page.reload();
  await cy(page, "roadSwitcher").waitFor();
  await expect(cy(page, "yearPrompt")).toHaveCount(0);

  // Now answer consent and reload again: the first consented boot stamps
  // the version number and must not wipe the dismissal while doing so.
  await cy(page, "acceptCookies").click();
  await page.reload();
  await cy(page, "roadSwitcher").waitFor();
  await expect(cy(page, "yearPrompt")).toHaveCount(0);
});

test("a first-year picks their row and gets the GIR starting plan", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await page.goto("/");
  await page.getByRole("button", { name: "That's me, freshman" }).click();

  await expect(cy(page, "yearPrompt")).toHaveCount(0);
  await expect(cy(page, "semester_title")).toContainText("Freshman");
  // the seed lays catalog subjects into the first year
  await expect(
    page.locator('[data-cy$="__semester_1"] .card-id').first(),
  ).toBeVisible();
});

test("a junior picks their row: the year is set, the road stays empty", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await page.goto("/");
  await page.getByRole("button", { name: "That's me, junior" }).click();

  await expect(cy(page, "semester_title")).toContainText("Junior");
  await expect(page.locator(".card-id")).toHaveCount(0);

  await page.reload();
  await cy(page, "roadSwitcher").waitFor();
  await expect(cy(page, "yearPrompt")).toHaveCount(0);
});

test("an MEng student picks the fifth year, and keeps its row", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await expect(cy(page, "yearPrompt")).toContainText("In an MEng?");
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await page.getByRole("button", { name: "That's me, fifth year" }).click();

  await expect(cy(page, "semester_title")).toContainText("Fifth Year");
  await expect(page.locator('[data-cy$="__semester_13"]')).toBeVisible();
});

test("a persisted road's audit computes on load (one request per program)", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    $0$: {
      name: "Course 6-3",
      coursesOfStudy: ["girs", "major6-3"],
      subjects: [{ subject_id: "8.01", semester: 1 }],
    },
  });

  const progressBodies = new Map<string, string[]>();
  page.on("request", (request) => {
    const match = /requirements\/progress\/([^/]+)\//.exec(request.url());
    if (match !== null) {
      const body = request.postDataJSON() as {
        selectedSubjects: { subject_id: string }[];
      };
      progressBodies.set(
        decodeURIComponent(match[1]),
        body.selectedSubjects.map((s) => s.subject_id),
      );
    }
  });

  await page.goto("/");
  await cy(page, "roadSwitcher").waitFor();

  // Every program on the road is scored, against the road's actual
  // contents rather than an empty default road.
  await expect
    .poll(() => [...progressBodies.keys()].sort())
    .toEqual(["girs", "major6-3"]);
  expect(progressBodies.get("girs")).toContain("8.01");
  expect(progressBodies.get("major6-3")).toContain("8.01");
  // MainPage's data-cy="audit" overrides the panel's own hook.
  await expect(cy(page, "audit")).toContainText("% complete");
  await expect(cy(page, "audit")).not.toContainText("Loading progress...");
});

test("an unknown road id rewrites the URL to the road actually shown", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    $0$: {
      name: "Course 6-3",
      coursesOfStudy: ["girs"],
      subjects: [{ subject_id: "8.01", semester: 1 }],
    },
  });
  await page.goto("/road/DOESNOTEXIST");
  await cy(page, "roadSwitcher").waitFor();
  await expect(cy(page, "roadSwitcher")).toContainText("Course 6-3");
  await expect
    .poll(() => decodeURIComponent(page.url()))
    .toContain("/road/$0$");
});

test("a consented visitor with a stale version gets the version reset", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  // After the seed, so it wins: a version from an older schema.
  await context.addInitScript(() => {
    if (sessionStorage.getItem("seededStale") === null) {
      sessionStorage.setItem("seededStale", "1");
      localStorage.setItem(
        "versionNumber",
        JSON.stringify({ v: "0.9.0", e: 0 }),
      );
      // Already migrated, or the cookie migration stamps the version
      // itself before the boot loader runs.
      localStorage.setItem(
        "storageMigrated",
        JSON.stringify({ v: true, e: 0 }),
      );
    }
  });
  await page.goto("/");
  await expect(cy(page, "roadSwitcher")).toBeVisible();
  // The boot loader resets local state and stamps the current version;
  // that only happens if it sees the stored consent.
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("versionNumber") ?? "null"),
  );
  expect(stored?.v).toBe("1.0.0");
});
