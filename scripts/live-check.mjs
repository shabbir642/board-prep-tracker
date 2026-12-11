// Checks a deployed copy of the app the way she would use it, at the Galaxy Tab A9's three shapes:
// landscape (1340x800), portrait (800x1340) and split-screen (670x800).
//
//   node scripts/live-check.mjs https://your-app.vercel.app
//
// Everything here stays on the test browser's own storage: it sets up without linking to the
// server, so it never claims the Student role and leaves nothing behind in the database.
import { chromium } from "@playwright/test";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) throw new Error("Usage: node scripts/live-check.mjs <url>");

const SHAPES = { landscape: [1340, 800], portrait: [800, 1340], split: [670, 800] };
const SCREENS = ["/", "/plan", "/subjects", "/subjects/geography", "/papers", "/drills", "/tests", "/progress", "/focus", "/clat", "/exam-admin", "/settings", "/settings/shared"];

const audit = () => {
  const small = [];
  for (const el of document.querySelectorAll("a, button, input, select, textarea, [role=button], [role=radio]")) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || el.closest("[hidden]")) continue;
    if (el.tagName === "INPUT" && ["checkbox", "radio", "file"].includes(el.type) && el.closest("label")) continue;
    if (el.tagName === "A" && getComputedStyle(el).display === "inline") continue;
    if (r.height < 43.5 || r.width < 43.5) small.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return { overflow: document.documentElement.scrollWidth - window.innerWidth, small: [...new Set(small)] };
};

let failed = 0;
const browser = await chromium.launch();

for (const [shape, [width, height]] of Object.entries(SHAPES)) {
  const done = [];
  const step = async (name, fn) => {
    try {
      await fn();
      done.push(`  ok    ${name}`);
    } catch (e) {
      failed++;
      done.push(`  FAIL  ${name}: ${String(e.message ?? e).split("\n")[0]}`);
    }
  };
  const ctx = await browser.newContext({ viewport: { width, height }, timezoneId: "Asia/Kolkata", acceptDownloads: true, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const h1 = () => page.getByRole("heading", { level: 1 }).filter({ visible: true }).first();

  await step("onboarding builds a plan", async () => {
    await page.goto(base + "/");
    await page.getByPlaceholder("Your name").fill("Trial");
    const skip = page.getByRole("button", { name: /Skip for now/ });
    if (await skip.isVisible().catch(() => false)) await skip.click();
    else await page.getByRole("button", { name: "Next" }).click();
    await page.getByText("When are your exams?").waitFor();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Build my plan" }).click();
    await page.getByRole("heading", { name: /Hi Trial/ }).waitFor();
  });

  await step("two tasks marked done", async () => {
    for (let i = 0; i < 2; i++) {
      await page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Done", exact: true }) }).first().getByRole("button", { name: "Done", exact: true }).click();
      await page.getByText(new RegExp(`${i + 1} of \\d+ done`)).first().waitFor();
    }
  });

  await step("exam timer starts and stops", async () => {
    await page.goto(base + "/papers");
    await page.getByRole("button", { name: /Sample paper/ }).first().click();
    await page.getByRole("button", { name: "Start writing now" }).click();
    await page.getByRole("button", { name: "I've finished" }).waitFor();
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "I've finished" }).click();
  });

  await step("mock score logged", async () => {
    const log = page.getByRole("button", { name: /Log score and weak chapters|Edit score and weak chapters/ });
    if (await log.isVisible().catch(() => false)) await log.click();
    await page.getByPlaceholder("e.g. 58").fill("60");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText(/60\/80/).first().waitFor();
  });

  await step("backup exports a file", async () => {
    await page.goto(base + "/settings");
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
    if (!/board-prep-backup-.*\.json/.test(file.suggestedFilename())) throw new Error("unexpected file " + file.suggestedFilename());
  });

  await step("data is still there after a reload", async () => {
    await page.goto(base + "/");
    await page.reload();
    await page.getByText(/2 of \d+ done/).first().waitFor();
    await page.goto(base + "/papers");
    await page.getByText(/60\/80/).first().waitFor();
  });

  await step("installable: manifest, icons, service worker", async () => {
    const m = await (await ctx.request.get(base + "/manifest.json")).json();
    if (m.display !== "standalone" || m.orientation !== "any") throw new Error("manifest display/orientation");
    for (const icon of m.icons) if ((await ctx.request.get(base + icon.src)).status() !== 200) throw new Error("icon " + icon.src);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.waitForFunction(async () => !!(await (await caches.open("bpt-meta")).match("/__build")), null, { timeout: 90_000 });
  });

  await step("no screen scrolls sideways or has a small touch target", async () => {
    const bad = [];
    for (const path of SCREENS) {
      await page.goto(base + path);
      await h1().waitFor();
      await page.waitForTimeout(200);
      const a = await page.evaluate(audit);
      if (a.overflow > 0 || a.small.length) bad.push(`${path} overflow ${a.overflow}px ${a.small.join(" | ")}`);
    }
    if (bad.length) throw new Error(bad.join(" ;; "));
  });

  await step("works with the internet off", async () => {
    await ctx.setOffline(true);
    await page.goto(base + "/");
    await page.getByText(/2 of \d+ done/).first().waitFor();
    for (const path of ["/plan", "/papers", "/focus", "/subjects/history", "/settings"]) {
      await page.goto(base + path);
      await h1().waitFor();
    }
    await page.goto(base + "/");
    await page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Done", exact: true }) }).first().getByRole("button", { name: "Done", exact: true }).click();
    await page.getByText(/3 of \d+ done/).first().waitFor();
    await page.reload();
    await page.getByText(/3 of \d+ done/).first().waitFor();
    await ctx.setOffline(false);
  });

  console.log(`${shape} ${width}x${height}\n${done.join("\n")}`);
  await ctx.close();
}

await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
