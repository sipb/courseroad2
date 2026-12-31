import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  cy,
  mockFireroad,
  seedLocalRoads,
  seedReturningVisitor,
} from "./support/app";

/** Terms fold to their header and class ids, singly or a year at a time,
 *  in both road layouts, and stay folded across a reload. */

async function openRoad(
  context: BrowserContext,
  page: Page,
  layout: "grid" | "classic",
) {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    $0$: {
      name: "Road",
      coursesOfStudy: ["girs"],
      subjects: [
        { subject_id: "8.01", semester: 1 },
        { subject_id: "18.01", semester: 1 },
        { subject_id: "18.02", semester: 3 },
        { subject_id: "6.006", semester: 0 },
      ],
    },
  });
  await page.goto("/road/$0$");
  await page.locator("#canvasScroll").waitFor();
  // A new visitor starts on the grid; only classic needs Settings.
  if (layout === "classic") {
    await cy(page, "settingsButton").click();
    await cy(page, "roadLayoutOption-classic").click();
    await page.keyboard.press("Escape");
  }
  const canvas = page.locator(".road-canvas");
  if (layout === "classic") {
    await expect(canvas).toHaveClass(/is-classic/);
  } else {
    await expect(canvas).not.toHaveClass(/is-classic/);
  }
}

for (const layout of ["grid", "classic"] as const) {
  test(`terms and years collapse in the ${layout} layout`, async ({
    context,
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 1000 });
    await openRoad(context, page, layout);
    const fall = page.locator('[data-cy$="__semester_1"]');
    const toggle = fall.locator('[data-cy="termCollapseToggle"]');

    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(fall.locator(".card-id")).toHaveCount(0);
    await expect(fall.locator(".fold-chips")).toContainText("8.01");
    await expect(fall.locator(".fold-chips")).toContainText("18.01");
    await page.screenshot({
      path: `test-results/collapse-${layout}-term.png`,
    });

    // The year toggle reads folded only once every term is.
    const year = page.locator('[data-cy="yearCollapseToggle"]').first();
    await expect(year).toHaveAttribute("aria-expanded", "true");
    await year.click();
    await expect(year).toHaveAttribute("aria-expanded", "false");
    const spring = page.locator('[data-cy$="__semester_3"]');
    await expect(spring.locator(".card-id")).toHaveCount(0);
    await expect(spring.locator(".fold-chips")).toContainText("18.02");
    await page.screenshot({
      path: `test-results/collapse-${layout}-year.png`,
    });

    // Prior credit folds the same way once it holds a class.
    const prior = page.locator('[data-cy$="__semester_0"]');
    await prior.locator('[data-cy="termCollapseToggle"]').click();
    await expect(prior.locator(".card-id")).toHaveCount(0);
    await expect(prior.locator(".fold-chips")).toContainText("6.006");
    await page.screenshot({
      path: `test-results/collapse-${layout}-prior.png`,
    });

    await page.reload();
    await page.locator("#canvasScroll").waitFor();
    await expect(
      page.locator('[data-cy="yearCollapseToggle"]').first(),
    ).toHaveAttribute("aria-expanded", "false");

    await page.locator('[data-cy="yearCollapseToggle"]').first().click();
    await expect(fall.locator(".card-id")).toHaveCount(2);
  });
}

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });

  test("toggles are 44px tap targets that leave the hours tappable", async ({
    context,
    page,
  }) => {
    await openRoad(context, page, "grid");
    const fall = page.locator('[data-cy$="__semester_1"]');
    const toggle = fall.locator('[data-cy="termCollapseToggle"]');
    const hours = fall.locator(".term-stats .term-hours");

    // What a tap at a point would land on, read from the page.
    const hitAt = (x: number, y: number) =>
      page.evaluate(
        ([px, py]) => {
          const el = document.elementFromPoint(px, py);
          if (el?.closest('[data-cy="termCollapseToggle"]')) return "toggle";
          if (el?.closest(".term-hours")) return "hours";
          return "other";
        },
        [x, y],
      );

    const t = (await toggle.boundingBox())!;
    expect(await hitAt(t.x + t.width / 2, t.y - 12)).toBe("toggle");
    expect(await hitAt(t.x + t.width / 2, t.y + 28)).toBe("toggle");
    const h = (await hours.boundingBox())!;
    expect(await hitAt(h.x + h.width / 2, h.y + 2)).toBe("hours");
    await page.screenshot({ path: "test-results/collapse-phone-open.png" });

    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect((await fall.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(fall.locator(".fold-chips")).toContainText("18.01");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    await page.screenshot({ path: "test-results/collapse-phone-folded.png" });

    await fall.tap();
    await expect(fall.locator(".card-id")).toHaveCount(2);
  });
});

test("keyboard focus follows the toggle when a term folds and opens", async ({
  context,
  page,
}) => {
  await openRoad(context, page, "grid");
  const fall = page.locator('[data-cy$="__semester_1"]');
  const toggle = fall.locator('[data-cy="termCollapseToggle"]');
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  // The folded cell's ring is inset, so the clip doesn't hide it.
  const ring = await toggle.evaluate(
    (el) => getComputedStyle(el, "::after").boxShadow,
  );
  expect(ring).toContain("inset");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toBeFocused();
});
