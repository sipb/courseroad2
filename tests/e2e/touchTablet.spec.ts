import { expect, test } from "@playwright/test";
import { cy, openApp, searchPalette } from "./support/app";

/** A tablet: desktop layout under a coarse pointer. */
test.use({
  viewport: { width: 1024, height: 768 },
  hasTouch: true,
  isMobile: true,
});

test("the header's small links take a tap 21px off center", async ({
  context,
  page,
}) => {
  await openApp(context, page);
  for (const selector of [".header-brand", ".mode-btn"]) {
    const reached = await page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const box = el.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        return [-21, 21].map((dy) =>
          el.contains(document.elementFromPoint(x, y + dy)),
        );
      });
    expect(reached, selector).toEqual([true, true]);
  }
});

test("text fields are 16px, so iOS does not zoom on focus", async ({
  context,
  page,
}) => {
  await openApp(context, page);
  const sizes = () =>
    page
      .locator("input:visible:not([type=file]), textarea:visible")
      .evaluateAll((els) =>
        els.map((el) => parseFloat(getComputedStyle(el).fontSize)),
      );
  await searchPalette(page, "8.01");
  expect(Math.min(...(await sizes()))).toBeGreaterThanOrEqual(16);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await cy(page, "roadSwitcher").click();
  await cy(page, "importRoadButton").click();
  await page.locator("textarea").waitFor();
  expect(Math.min(...(await sizes()))).toBeGreaterThanOrEqual(16);
});
