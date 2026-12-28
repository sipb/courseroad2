import { expect, test } from "@playwright/test";
import catalog from "./fixtures/catalog.json" with { type: "json" };
import {
  cy,
  mockFireroad,
  seedLocalRoads,
  seedReturningVisitor,
} from "./support/app";

test("a class clicked before the catalog arrives opens when it does", async ({
  context,
  page,
}) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    $0$: {
      name: "Plan",
      coursesOfStudy: ["girs"],
      subjects: [{ subject_id: "8.01", semester: 1 }],
    },
  });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route("**/courses/all**", async (route) => {
    await held;
    await route.fulfill({ json: catalog });
  });

  await page.goto("/");
  const term = page.locator('[data-cy$="__semester_1"]');
  const units = term.locator('[data-cy="semesterUnits"]');
  await term.locator(".card-id", { hasText: "8.01" }).click();
  await expect(cy(page, "classInfoPending")).toContainText("Loading details");
  await expect(units).toBeHidden();

  release();
  await expect(cy(page, "classInfoCard")).toContainText("Classical Mechanics");
  await expect(cy(page, "classInfoPending")).toHaveCount(0);
  await expect(units).toBeVisible();
});

test("Try again shows that it is trying", async ({ context, page }) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    $0$: {
      name: "Plan",
      coursesOfStudy: ["girs"],
      subjects: [{ subject_id: "8.01", semester: 1 }],
    },
  });
  let failing = true;
  let retries = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route("**/courses/all**", async (route) => {
    if (failing) {
      return route.fulfill({ status: 500, json: {} });
    }
    retries++;
    await held;
    await route.fulfill({ json: catalog });
  });

  await page.goto("/");
  const card = page.locator('[data-cy$="__semester_1"] .card-id');
  await card.filter({ hasText: "8.01" }).click();
  const retry = cy(page, "classInfoPending").getByRole("button", {
    name: "Try again",
  });
  await expect(retry).toBeEnabled({ timeout: 15_000 });
  failing = false;
  await retry.press("Enter");
  await expect(retry).toHaveAttribute("aria-busy", "true");
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  expect(retries).toBe(1);

  release();
  await expect(cy(page, "classInfoCard")).toContainText("Classical Mechanics");
});
