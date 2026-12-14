import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

// The whole test loop with two real "devices": her tablet and his phone.
// Guardian creates a test → she attempts it with a photo → the clock hands it in → he checks it
// → she sees her marks, his comments and the model answer.

const CRON = "Bearer e2e-cron-secret-123";
const MODEL_ANSWER = "It brought together many social groups and ideologies under one party.";

/** A small real PNG, so the tablet-side compression has something to decode. */
function png(width = 64, height = 64): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0xd0)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

async function onboardStudent(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Your name").fill("Asha");
  await page.getByPlaceholder("From your brother").fill("e2e-setup-code");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("When are your exams?")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click(); // dates: keep the placeholders
  await page.getByRole("button", { name: "Next" }).click(); // hours
  await page.getByRole("button", { name: "Next" }).click(); // how prepared
  await page.getByRole("button", { name: "Build my plan" }).click();
  await expect(page.getByRole("heading", { name: /Hi Asha/ })).toBeVisible();
}

test("Guardian sets a test, she attempts it, he checks it, she sees the result", async ({ browser }) => {
  const tablet: BrowserContext = await browser.newContext({ viewport: { width: 1340, height: 800 } });
  const phone: BrowserContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const her = await tablet.newPage();
  const him = await phone.newPage();

  // ---- she sets up the tablet and invites him ----
  await onboardStudent(her);
  await her.goto("/settings#devices");
  await her.getByRole("button", { name: /^Invite / }).click();
  const invite = (await her.locator('[aria-label^="Code "]').innerText()).trim();
  expect(invite).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  // ---- a stranger can't get in; he can, with the code ----
  await him.goto("/");
  await expect(him.getByRole("heading", { name: "Enter your code" })).toBeVisible();
  await him.getByPlaceholder("ABCD-EFGH").fill("AAAA-AAAA");
  await him.getByRole("button", { name: "Continue" }).click();
  await expect(him.getByText("That code isn't right")).toBeVisible();
  await him.getByPlaceholder("ABCD-EFGH").fill(invite);
  await him.getByRole("button", { name: "Continue" }).click();
  await expect(him.getByRole("heading", { name: "Asha's board prep" })).toBeVisible();

  // ---- he creates a test: one MCQ, one short answer with a model answer ----
  await him.getByRole("link", { name: "Tests" }).click();
  await him.getByRole("link", { name: "New test" }).click();
  await him.getByLabel("Title").fill("One-Party Dominance check");
  // The page he just left stays in the DOM (hidden) for instant back-navigation, so pick the visible one.
  await him.getByLabel("Subject").filter({ visible: true }).selectOption("polsci");
  await him.getByLabel("Time limit in minutes").fill("5");

  await him.getByRole("button", { name: "Multiple choice" }).click();
  await him.getByLabel("Question 1 text").fill("The first general election in India was held in which year?");
  for (const [letter, value] of [["A", "1947"], ["B", "1950"], ["C", "1952"], ["D", "1957"]]) await him.getByLabel(`Question 1 option ${letter}`).fill(value);
  await him.getByLabel("Option C is correct").check();

  await him.getByRole("button", { name: "Short answer" }).click();
  await him.getByLabel("Question 2 text").fill("Why was the Congress described as a social and ideological coalition?");
  await him.getByLabel("Marking points / model answer (hidden from her)").fill(MODEL_ANSWER);

  await him.getByRole("button", { name: "Send to her" }).click();
  await expect(him.getByRole("heading", { name: "With her now" })).toBeVisible();

  // ---- it appears on her Today screen; the answer key is not on her device ----
  await her.clock.install();
  await her.goto("/");
  const card = her.getByRole("link", { name: /Test from Bhai · Political Science/ });
  await expect(card).toBeVisible();
  const cached = await her.evaluate(async () => (await fetch("/api/tests")).text());
  expect(cached).toContain("One-Party Dominance check");
  expect(cached).not.toContain("ideologies under one party");
  expect(cached).not.toContain('"correct"');

  // ---- she attempts it: an MCQ, a typed answer and a photo ----
  await card.click();
  await her.getByRole("button", { name: "Start the test" }).click();
  await expect(her.getByRole("timer")).toBeVisible();
  await her.getByRole("radio", { name: /1952/ }).click();
  await her.getByLabel("Answer to question 2").fill("It had many groups, classes and interests inside one party.");
  await her.locator('input[type="file"]').setInputFiles({ name: "answer.png", mimeType: "image/png", buffer: png() });
  await expect(her.getByRole("button", { name: "Open Photo 1 for question 2" })).toBeVisible();
  await her.clock.runFor(3000); // let the autosave run
  await expect(her.getByText("All answers saved")).toBeVisible();
  await expect(her.getByText("2 of 2 answered")).toBeVisible();

  // Answers survive a reload mid-test.
  await her.reload();
  await expect(her.getByLabel("Answer to question 2")).toHaveValue(/many groups/);
  await expect(her.getByRole("radio", { name: /1952/ })).toHaveAttribute("aria-checked", "true");

  // ---- time runs out: it hands itself in ----
  // Let the reload's background requests finish first: the test clock is about to jump, and a
  // request caught mid-flight would measure the server's clock against two different times.
  await her.waitForLoadState("networkidle");
  await her.clock.fastForward("06:00");
  await expect(her.getByText(/Handed in when time ran out/)).toBeVisible();
  await expect(her.getByText("Multiple choice: 1 of 1.")).toBeVisible();
  await expect(her.getByText(/Waiting for Bhai to check/)).toBeVisible();
  await expect(her.getByText(MODEL_ANSWER)).toHaveCount(0);

  // ---- the evening job tells him a test is waiting (and only the scheduler may run it) ----
  await him.goto("/guardian/reports");
  await him.getByLabel(/More than 30% behind/).uncheck(); // keep this run about the test
  await expect(him.getByLabel(/More than 30% behind/)).not.toBeChecked();
  expect((await him.request.get("/api/cron/daily-alerts")).status()).toBe(401);
  expect((await him.request.get("/api/cron/daily-alerts", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  const job = await him.request.get("/api/cron/daily-alerts", { headers: { authorization: CRON } });
  expect(await job.json()).toEqual({ ok: true, raised: 1 });
  const again = await him.request.get("/api/cron/daily-alerts", { headers: { authorization: CRON } });
  expect(await again.json()).toEqual({ ok: true, raised: 0 }); // at most one a day
  await him.goto("/guardian");
  await expect(him.getByText("A test is waiting for you")).toBeVisible();
  await him.getByRole("button", { name: "Got it" }).click();
  await expect(him.getByText("A test is waiting for you")).toHaveCount(0);
  // Her tablet is never given alerts or reports.
  expect(await her.evaluate(async () => (await fetch("/api/guardian/reports")).status)).toBe(403);

  // ---- he checks it ----
  await him.goto("/guardian/tests");
  await expect(him.getByRole("heading", { name: "To check (1)" })).toBeVisible();
  await him.getByRole("link", { name: "Check", exact: true }).click();
  await expect(him.getByText("It had many groups, classes and interests inside one party.")).toBeVisible();
  await expect(him.getByText(MODEL_ANSWER)).toBeVisible();
  await expect(him.getByText("Marked automatically: 1 / 1")).toBeVisible();
  const photo = him.locator('img[alt="Photo 1 for question 2"]');
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(him.getByRole("button", { name: "Return to her" })).toBeDisabled(); // written answer not marked yet
  await him.getByLabel("Marks for question 2").fill("2");
  await him.getByLabel("Comment for question 2").fill("Good. Add one example.");
  await him.getByLabel("Overall comment").fill("Solid start.");
  await him.getByLabel("One thing to improve").fill("Give one example for each point.");
  await him.getByRole("button", { name: "Return to her" }).click();
  await him.getByRole("button", { name: "Yes, return it" }).click();
  await expect(him.getByRole("heading", { name: "Scores so far" })).toBeVisible();
  await expect(him.getByText("3/4 (75%)").filter({ visible: true })).toBeVisible();

  // ---- she sees marks, comments and the model answer ----
  await her.goto("/tests");
  await expect(her.getByText(/Checked · 3\/4 \(75%\)/)).toBeVisible();
  await her.getByRole("link", { name: /One-Party Dominance check/ }).click();
  await expect(her.getByText("Solid start.")).toBeVisible();
  await expect(her.getByText("Give one example for each point.")).toBeVisible();
  await expect(her.getByText("Good. Add one example.")).toBeVisible();
  await her.getByText("Model answer / marking points").click();
  await expect(her.getByText(MODEL_ANSWER)).toBeVisible();

  // ---- the weekly report: the Sunday job runs, and this week's report shows the test ----
  const weekly = await him.request.get("/api/cron/weekly-report", { headers: { authorization: CRON } });
  expect(await weekly.json()).toMatchObject({ ok: true, reports: 1 });
  await him.goto("/guardian/reports");
  await him.getByRole("button", { name: "Build this week's so far" }).click();
  await expect(him.getByText('Your test "One-Party Dominance check": 3/4 (75%).')).toBeVisible();
  await expect(him.getByRole("heading", { name: "One thing to say or do" })).toBeVisible();
  await expect(him.getByRole("heading", { name: "Top 3 chapters for next week" })).toBeVisible();
  await expect(him.getByRole("button", { name: "Download report (PDF)" })).toBeVisible();
  await expect(him.getByRole("combobox", { name: "Week" })).toContainText("in progress");
  await expect(him.getByRole("combobox", { name: "Week" }).locator("option")).toHaveCount(2); // last week's, from the job, is kept

  // ---- and he still can't change anything of hers ----
  const refused = await him.evaluate(async () => {
    const r = await fetch("/api/sync/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records: [{ table: "settings", id: "hoursPerDay", data: { id: "hoursPerDay", updatedAt: Date.now(), value: 12 } }] }) });
    return (await r.json()) as { accepted: number; rejected: { reason: string }[] };
  });
  expect(refused.accepted).toBe(0);
  expect(refused.rejected[0].reason).toBe("forbidden");

  await tablet.close();
  await phone.close();
});
