import { expect, test } from "@playwright/test";

// Her tablet with no internet: every screen still opens, work is saved, and nothing is lost on a
// reload. Runs before the test-flow spec and never links to the server, so that spec can still
// claim the Student role.

test("works offline once it has been opened online", async ({ browser }) => {
  const tablet = await browser.newContext({ viewport: { width: 800, height: 1340 } }); // portrait
  const page = await tablet.newPage();

  // ---- first visit, online: set up without linking ----
  await page.goto("/");
  await page.getByPlaceholder("Your name").fill("Meera");
  await page.getByRole("button", { name: /Skip for now/ }).click(); // carries on to the next step
  await expect(page.getByText("When are your exams?")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Build my plan" }).click();
  await expect(page.getByRole("heading", { name: /Hi Meera/ })).toBeVisible();

  // ---- installable: manifest, icons and a service worker in charge of the page ----
  const manifest = await (await page.request.get("/manifest.json")).json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/", orientation: "any" });
  expect(manifest.icons.some((i: { sizes: string; purpose: string }) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);

  // ---- every screen is saved for offline use ----
  await expect
    .poll(async () => page.evaluate(async () => (await (await caches.open("bpt-meta")).match("/__build"))?.text() ?? null), { timeout: 60_000 })
    .not.toBeNull();
  const saved = await page.evaluate(async () => (await (await caches.open("bpt-pages")).keys()).map((r) => new URL(r.url).pathname));
  expect(saved).toEqual(expect.arrayContaining(["/", "/plan", "/papers", "/focus", "/tests/attempt", "/subjects/economics", "/settings", "/guardian/reports"]));
  // Her data and sign-in are never kept in the page cache.
  const everything = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname);
    return urls;
  });
  expect(everything.filter((u) => u.startsWith("/api/"))).toEqual([]);

  // ---- the internet goes away ----
  await tablet.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: /Hi Meera/ })).toBeVisible();

  // Mark the first task done while offline.
  const firstTask = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Done" }) }).first();
  await firstTask.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/1 of \d+ done/)).toBeVisible();

  // Move around the app using the bottom tab bar and direct links.
  const nav = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await nav.getByRole("link", { name: "Plan" }).click();
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toContainText(/plan/i);
  await nav.getByRole("link", { name: "Subjects" }).click();
  await expect(page.getByRole("link", { name: /Economics/ }).filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("link", { name: /Economics/ }).filter({ visible: true }).first().click();
  await expect(page.getByText("Money and Banking").filter({ visible: true }).first()).toBeVisible();

  for (const path of ["/papers", "/focus", "/progress", "/drills", "/tests", "/settings", "/clat", "/exam-admin"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }), `offline ${path}`).toBeVisible();
  }

  // ---- nothing was lost: a full reload offline still shows the finished task ----
  await page.goto("/");
  await expect(page.getByText(/1 of \d+ done/)).toBeVisible();

  // A screen that doesn't exist gets a friendly page, not the browser's error.
  await page.goto("/no-such-screen");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();

  await tablet.setOffline(false);
  await tablet.close();
});
