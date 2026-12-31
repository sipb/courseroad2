import { expect, test } from "@playwright/test";
import {
  cy,
  mockFireroad,
  seedLocalRoads,
  seedReturningVisitor,
} from "./support/app";

/** A generic placeholder's detail opens the palette filtered to the real
 *  subjects that would fill it. */
test("a generic's detail finds real classes for it", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    $0$: {
      name: "Road",
      coursesOfStudy: ["girs"],
      subjects: [{ subject_id: "PHY1", semester: 1 }],
    },
  });
  await page.goto("/road/$0$");
  await cy(page, "classInSemester1_PHY1").locator(".card-body").click();
  await expect(cy(page, "classInfoCard")).toBeVisible();

  const find = cy(page, "findFromGeneric");
  await expect(find).toHaveText("Find a Physics 1 GIR subject");
  await find.click();
  await expect(page.locator(".token-chip")).toHaveText("Physics I");
});
