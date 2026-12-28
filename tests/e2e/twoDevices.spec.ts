import { expect, test, type BrowserContext } from "@playwright/test";
import { cy, mockFireroad, seedReturningVisitor } from "./support/app";

/** One road on a server that follows FireRoad's sync rules
 *  (sync/operations.py in fireroad-server). */
function sharedRoad() {
  const subject = (subject_id: string) => ({
    subject_id,
    title: subject_id,
    semester: 1,
    units: 12,
    overrideWarnings: false,
  });
  const road = {
    name: "Shared",
    agent: "",
    changed: "2026-08-01T00:00:00.000Z",
    contents: {
      coursesOfStudy: ["girs"],
      selectedSubjects: [subject("8.01"), subject("18.01")],
      progressOverrides: {},
      progressAssertions: {},
    },
  };
  const agents: string[] = [];
  const attach = (context: BrowserContext) =>
    context.route("https://fireroad.mit.edu/**", (route) => {
      const url = new URL(route.request().url());
      const ok = (json: object) =>
        route.fulfill({ json: { success: true, ...json } });
      switch (url.pathname + url.search) {
        case "/verify/":
          return ok({ current_semester: 1 });
        case "/sync/roads/":
          return ok({ files: { "100": road } });
        case "/sync/roads/?id=100":
          return ok({ file: road });
        case "/prefs/notes/":
          return ok({ notes: {} });
        case "/prefs/favorites/":
          return ok({ favorites: [] });
        case "/set_semester/":
          return ok({});
        case "/sync/sync_road/": {
          const sent = route.request().postDataJSON();
          const modified = Date.parse(road.changed);
          if (modified > Date.parse(sent.downloaded)) {
            if (modified >= Date.parse(sent.changed)) {
              return ok({ result: "update_local", id: 100, ...road });
            }
            if (!sent.override && sent.agent !== road.agent) {
              return ok({
                result: "conflict",
                other_name: road.name,
                other_agent: road.agent,
                other_date: road.changed,
                other_contents: road.contents,
              });
            }
          }
          agents.push(sent.agent);
          Object.assign(road, {
            agent: sent.agent,
            changed: new Date(Date.parse(sent.changed) + 1).toISOString(),
            contents: sent.contents,
          });
          return ok({ result: "update_remote", changed: road.changed });
        }
        default:
          return route.fallback();
      }
    });
  const subjects = () =>
    road.contents.selectedSubjects.map((s) => s.subject_id);
  return { attach, agents, subjects };
}

test("two devices with the same tab number get a conflict, not an overwrite", async ({
  browser,
}) => {
  const server = sharedRoad();
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
  ]);
  // Together, so the two clocks agree.
  await Promise.all(contexts.map((context) => mockFireroad(context)));
  const [first, second] = await Promise.all(
    contexts.map(async (context) => {
      await seedReturningVisitor(context);
      await context.addInitScript(() => {
        const entry = (v: unknown) => JSON.stringify({ v, e: 0 });
        localStorage.setItem("accessInfo", entry({ access_token: "token" }));
        localStorage.setItem("hasLoggedIn", entry("true"));
      });
      await server.attach(context);
      const page = await context.newPage();
      await page.goto("/road/100");
      await expect(cy(page, "classInSemester1_8_01")).toBeVisible();
      return page;
    }),
  );

  await cy(first, "classInSemester1_8_01")
    .locator(".card-body")
    .press("Delete");
  await expect.poll(server.subjects).toEqual(["18.01"]);

  await cy(second, "classInSemester1_18_01")
    .locator(".card-body")
    .press("Delete");
  const dialog = second.getByRole("dialog", { name: "Save conflict" });
  await expect(dialog).toBeVisible();
  expect(server.subjects()).toEqual(["18.01"]);

  // Both are "Tab 1"; the code that tells them apart stays out of sight.
  expect(server.agents[0]).toMatch(/ Tab 1 #[0-9a-z]{5}$/);
  await expect(dialog.getByText(/ Tab 1$/)).toHaveCount(2);

  await dialog
    .getByRole("button", { name: "Keep the version in this tab" })
    .click();
  await expect.poll(server.subjects).toEqual(["8.01"]);
  await Promise.all(contexts.map((context) => context.close()));
});
