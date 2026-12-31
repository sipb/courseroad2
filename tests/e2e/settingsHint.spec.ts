import { expect, test } from "@playwright/test";
import {
  cy,
  mockFireroad,
  searchPalette,
  seedReturningVisitor,
} from "./support/app";

test("a dot marks Settings until it is first opened", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await mockFireroad(context);
  await seedReturningVisitor(context);
  // The shared seed marks Settings seen; this visitor has not opened it.
  await context.addInitScript(() => {
    if (sessionStorage.getItem("seeded") === null) {
      localStorage.removeItem("seenSettingsNotice");
      sessionStorage.setItem("seeded", "1");
    }
  });

  await page.goto("/");
  await expect(page.locator(".base-toast-message")).toHaveCount(0);
  await expect(cy(page, "settingsHintDot")).toBeVisible();
  const settings = cy(page, "settingsButton");
  await expect(settings).toHaveAccessibleName("Settings (layout and theme)");

  await settings.click();
  const sheet = page.getByRole("dialog", { name: "Settings" });
  await expect(sheet).toBeVisible();
  await expect(cy(page, "settingsHintDot")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(settings).toHaveAccessibleName("Settings");

  await page.reload();
  await page.locator("#canvasScroll").waitFor();
  await expect(cy(page, "settingsHintDot")).toHaveCount(0);
});

test("opening Settings from the palette clears the dot too", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await mockFireroad(context);
  await seedReturningVisitor(context);
  await context.addInitScript(() => {
    localStorage.removeItem("seenSettingsNotice");
  });

  await page.goto("/");
  await expect(cy(page, "settingsHintDot")).toBeVisible();
  await searchPalette(page, "settings");
  await page
    .locator(".palette")
    .getByText("Settings", { exact: true })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await expect(cy(page, "settingsHintDot")).toHaveCount(0);
});
