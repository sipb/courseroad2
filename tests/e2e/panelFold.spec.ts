import { expect, test, type Page } from "@playwright/test";
import {
  cy,
  mockFireroad,
  seedLocalRoads,
  seedReturningVisitor,
} from "./support/app";

/**
 * The plan's progress panel and Explore's connections panel fold to a rail
 * with one shared preference. Whatever holds a folded panel open (a class
 * detail, a selection) goes when Hide is pressed, and focus always lands
 * on the control that replaces the one that disappeared.
 */

test.beforeEach(async ({ context, page }) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    r1: {
      name: "Fold road",
      coursesOfStudy: ["girs"],
      subjects: [{ subject_id: "18.01", semester: 1 }],
    },
  });
  await page.goto("/");
  await page.locator("#canvasScroll").waitFor();
});

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

test("Hide on the plan closes an open class detail and folds", async ({
  page,
}) => {
  await button(page, "Hide progress").click();
  await expect(button(page, "Show progress")).toBeFocused();

  // A class detail lives in the panel, so opening one unfolds it.
  await cy(page, "classInSemester1_18_01").click();
  await expect(page.locator(".panel-detail")).toBeVisible();
  await expect(button(page, "Show progress")).toHaveCount(0);

  await button(page, "Hide progress").click();
  await expect(page.locator(".panel-detail")).toHaveCount(0);
  await expect(button(page, "Show progress")).toBeFocused();
});

test("Explore folds with the plan; a selection holds it open", async ({
  page,
}) => {
  await cy(page, "exploreButton").click();
  const node = cy(page, "connectionNode_18_01");
  await expect(node).toBeVisible();

  await button(page, "Hide connections").click();
  await expect(button(page, "Show connections")).toBeFocused();

  await node.click();
  await expect(cy(page, "connectionSelectedId")).toHaveText("18.01");

  // Clearing from the keyboard refolds; focus moves to the rail rather
  // than falling to the page.
  await button(page, "Clear selection").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Show connections")).toBeFocused();

  // Hide while a node is selected clears the selection and folds.
  await node.click();
  await button(page, "Hide connections").click();
  await expect(button(page, "Show connections")).toBeFocused();
  await expect(cy(page, "connectionSelectedId")).toHaveCount(0);

  // One preference: the plan is folded too.
  await page
    .getByRole("navigation", { name: "Mode" })
    .getByRole("link", { name: "Plan" })
    .click();
  await expect(button(page, "Show progress")).toBeVisible();
});

test("Tidy layout keeps the cards' titles", async ({ context, page }) => {
  // Six subjects in one term make one wide row: fitting all of it into a
  // narrow canvas would go compact without Tidy's zoom floor.
  await seedLocalRoads(context, {
    r1: {
      name: "Wide road",
      coursesOfStudy: ["girs"],
      subjects: ["8.01", "18.01", "18.02", "8.02", "6.0001", "6.006"].map(
        (subject_id) => ({ subject_id, semester: 1 }),
      ),
    },
  });
  await page.setViewportSize({ width: 900, height: 600 });
  await page.reload();
  await cy(page, "exploreButton").click();
  await expect(page.locator('[data-cy^="connectionNode_"]')).toHaveCount(6);

  await button(page, "Tidy layout").click();
  await expect(page.locator(".node-title").first()).toBeVisible();
});

test.describe("on a touch tablet", () => {
  test.use({
    viewport: { width: 1024, height: 768 },
    hasTouch: true,
    isMobile: true,
  });

  test("both rails are a 44px target", async ({ page }) => {
    await button(page, "Hide progress").click();
    const planRail = await button(page, "Show progress").boundingBox();
    expect(planRail!.width).toBe(44);

    await cy(page, "exploreButton").click();
    const exploreRail = await button(page, "Show connections").boundingBox();
    expect(exploreRail!.width).toBe(44);
  });
});
