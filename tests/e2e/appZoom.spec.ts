import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  cy,
  mockFireroad,
  seedLocalRoads,
  seedReturningVisitor,
} from "./support/app";

/* On a 4K-class window the shell is CSS-zoomed (--app-zoom). Zoom
   multiplies viewport units and splits on-screen px from layout px, so
   these pin the places that have to convert between the two. */

test.use({ viewport: { width: 3840, height: 2160 } });

test.beforeEach(async ({ context }) => {
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await seedLocalRoads(context, {
    r1: {
      name: "Zoomed road",
      coursesOfStudy: ["girs"],
      subjects: [
        { subject_id: "8.01", semester: 1 },
        { subject_id: "8.02", semester: 3 },
      ],
    },
  });
});

/** Waits out the opening camera animation: the box stops moving. */
async function settledBox(locator: Locator) {
  let last = "";
  await expect
    .poll(async () => {
      const box = JSON.stringify(await locator.boundingBox());
      const settled = box === last;
      last = box;
      return settled;
    })
    .toBe(true);
  return (await locator.boundingBox())!;
}

async function dragBy(
  page: Page,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10);
  }
  await page.mouse.up();
}

test("the zoomed shell fills exactly one window", async ({ page }) => {
  await page.goto("/road/r1");
  await cy(page, "roadSwitcher").waitFor();
  const size = await page.evaluate(() => ({
    shell: document.querySelector(".shell")!.getBoundingClientRect().height,
    scroll: document.documentElement.scrollHeight,
    width: document.documentElement.scrollWidth,
  }));
  expect(size).toEqual({ shell: 2160, scroll: 2160, width: 3840 });
});

test("a popover opens against its zoomed trigger", async ({ page }) => {
  await page.goto("/road/r1");
  const trigger = cy(page, "semester_title");
  await trigger.click();
  const popover = page.locator("[data-reka-popper-content-wrapper]");
  await expect(popover).toBeVisible();
  const t = (await trigger.boundingBox())!;
  const p = (await popover.boundingBox())!;
  expect(Math.abs(p.x - t.x)).toBeLessThan(4);
  expect(p.y - (t.y + t.height)).toBeGreaterThanOrEqual(0);
  expect(p.y - (t.y + t.height)).toBeLessThan(16);
});

test("graph nodes and the canvas follow the pointer", async ({ page }) => {
  await page.goto("/explore/r1");
  const node = page.locator(".node-slot .node").first();
  const start = await settledBox(node);

  await dragBy(page, start.x + 20, start.y + 10, 200, 100);
  const dragged = (await node.boundingBox())!;
  expect(Math.round(dragged.x - start.x)).toBe(200);
  expect(Math.round(dragged.y - start.y)).toBe(100);

  const svg = (await page.locator("svg:has(.node-slot)").boundingBox())!;
  await dragBy(
    page,
    svg.x + svg.width - 60,
    svg.y + svg.height - 200,
    -300,
    -150,
  );
  const panned = (await node.boundingBox())!;
  expect(Math.round(panned.x - dragged.x)).toBe(-300);
  expect(Math.round(panned.y - dragged.y)).toBe(-150);
});
