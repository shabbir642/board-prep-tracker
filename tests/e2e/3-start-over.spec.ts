import { expect, test } from "@playwright/test";

// Runs last: the test before this one leaves the app claimed, with a linked Student and Guardian.
test("the setup code erases everything so the app can be set up again", async ({ page }) => {
  const status = async () => (await page.request.get("/api/auth/status")).json();
  expect((await status()).claimed).toBe(true);

  await page.goto("/start-over");
  const erase = page.getByRole("button", { name: "Erase and start over" });
  await expect(erase).toBeDisabled();

  await page.getByLabel("Setup code").fill("not-the-setup-code");
  await page.getByLabel("Yes, erase everything").check();
  await erase.click();
  await expect(page.getByText("That code isn't right, or it has expired.")).toBeVisible();
  expect((await status()).claimed).toBe(true);

  await page.getByLabel("Setup code").fill("e2e-setup-code");
  await erase.click();
  await expect(page.getByText("Everything is erased.")).toBeVisible();
  expect(await status()).toEqual({ configured: true, claimed: false, me: null });

  // The next visitor is offered the Student's first-time setup again.
  await page.getByRole("button", { name: "Set up again" }).click();
  await expect(page.getByPlaceholder("Your name")).toBeVisible();
});
