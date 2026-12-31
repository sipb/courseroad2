import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { cy, mockFireroad, seedReturningVisitor } from "./support/app";

/** FireRoad returns the browser with a one-time ?code=. A second redemption
 *  is refused, as on the real server. */
async function mockLogin(context: BrowserContext): Promise<string[]> {
  const redeemed: string[] = [];
  await mockFireroad(context);
  await context.route("https://fireroad.mit.edu/**", (route) => {
    const url = new URL(route.request().url());
    const ok = (json: object) =>
      route.fulfill({ json: { success: true, ...json } });
    switch (url.pathname) {
      case "/fetch_token/": {
        const code = url.searchParams.get("code") ?? "";
        if (redeemed.includes(code)) {
          redeemed.push(code);
          return route.fulfill({ status: 403, json: {} });
        }
        redeemed.push(code);
        return ok({
          access_info: { access_token: "token", academic_id: "a@example.com" },
        });
      }
      case "/verify/":
        return ok({ current_semester: 1 });
      case "/sync/roads/":
        return ok({ files: {} });
      case "/prefs/notes/":
        return ok({ notes: {} });
      case "/prefs/favorites/":
        return ok({ favorites: [] });
      default:
        return route.fallback();
    }
  });
  return redeemed;
}

async function expectLoggedIn(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("accessInfo")))
    .not.toBeNull();
  await expect(cy(page, "roadSwitcher")).toBeVisible();
}

for (const path of ["/", "/road", "/explore"]) {
  test(`login return to ${path} spends the code once and drops it`, async ({
    context,
    page,
  }) => {
    const redeemed = await mockLogin(context);
    await seedReturningVisitor(context);

    await page.goto(`${path}?code=one-time&keep=1`);
    await expectLoggedIn(page);
    await expect(page).toHaveURL(/\/(road|explore)\/[^?]+\?keep=1$/);

    await page.reload();
    await expectLoggedIn(page);
    await expect(page).toHaveURL(/\?keep=1$/);
    await expect(page.getByText("Couldn't log you in")).toHaveCount(0);
    expect(redeemed).toEqual(["one-time"]);
  });
}
