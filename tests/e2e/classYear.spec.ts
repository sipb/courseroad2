import { expect, test, type BrowserContext } from "@playwright/test";
import { cy, mockFireroad } from "./support/app";

/** A first login: FireRoad has no semester (0) and no roads. */
async function mockFirstLogin(
  context: BrowserContext,
  people: { status: number; json: object },
): Promise<number[]> {
  const saved: number[] = [];
  await mockFireroad(context);
  await context.route("https://fireroad.mit.edu/**", (route) => {
    const ok = (json: object) =>
      route.fulfill({ json: { success: true, ...json } });
    switch (new URL(route.request().url()).pathname) {
      case "/fetch_token/":
        return ok({
          access_info: { access_token: "token", academic_id: "tim@mit.edu" },
        });
      case "/verify/":
        return ok({ current_semester: 0 });
      case "/set_semester/":
        // A cross-origin JSON post preflights first.
        if (route.request().method() === "POST") {
          saved.push(route.request().postDataJSON().semester);
        }
        return ok({});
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
  await context.route("**/cgi-bin/people.py?kerb=tim", (route) =>
    route.fulfill(people),
  );
  await context.addInitScript(() => {
    const entry = (v: unknown) => JSON.stringify({ v, e: 0 });
    localStorage.setItem("dismissedCookies", entry("true"));
    localStorage.setItem("versionNumber", entry("1.0.0"));
    localStorage.setItem("hasLoggedIn", entry("true"));
  });
  return saved;
}

test("a first login takes the class year from the directory", async ({
  context,
  page,
}) => {
  const saved = await mockFirstLogin(context, {
    status: 200,
    json: { year: 2 },
  });
  await page.goto("/road?code=one-time");
  await expect(cy(page, "semester_title")).toContainText("Junior");
  await expect(cy(page, "yearPrompt")).toHaveCount(0);
  expect(saved).toEqual([7]);
});

test("a first login the directory can't place is asked", async ({
  context,
  page,
}) => {
  const saved = await mockFirstLogin(context, {
    status: 400,
    json: { error: "user is not a student" },
  });
  await page.goto("/road?code=one-time");
  await expect(cy(page, "yearPrompt")).toBeVisible();
  expect(saved).toEqual([]);
});
