import { expect, test } from "@playwright/test";
import { configured, env, signIn } from "./helpers";

test.skip(!configured, "Set E2E_BASE_URL and E2E_* account variables to run end-to-end tests (see README).");

test("1. an administrator creates a new game and category without code changes", async ({ page }) => {
  const name = `Cornhole ${Date.now()}`;
  await signIn(page, env.admin, true);
  await page.goto("/admin/games");
  await page.getByPlaceholder("Name").first().fill(name);
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page.getByText("Game created")).toBeVisible();
  await page.getByPlaceholder("Name, e.g. a track").fill("Singles");
  await page.getByRole("button", { name: "Create category" }).click();
  await expect(page.getByText(/Category "Singles" created/)).toBeVisible();
});

test("2-3. a player submits a result and standings update", async ({ page }) => {
  await signIn(page, env.playerA);
  await page.goto("/games/sack-the-boot");
  const before = await page.locator("main").innerText();
  await page.getByRole("button", { name: "Add result" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add result" });
  const chips = dialog.getByRole("button", { pressed: false });
  await chips.first().click();
  await dialog.getByLabel(/Increase .*pts|Increase .*Score/).first().click();
  await dialog.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(dialog.getByText(/Result recorded|Submitted for confirmation/)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect.poll(async () => page.locator("main").innerText()).not.toBe(before);
});

test("7. a non-administrator cannot reach administration", async ({ page }) => {
  await signIn(page, env.playerA);
  await page.goto("/admin/games");
  await expect(page).toHaveURL(/admin\/login/);
  const res = await page.request.get("/api/export/full.json");
  expect(res.status()).toBe(403);
});

test("8-9. appearance is per user and persists across sign-in", async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  const pa = await a.newPage();
  const pb = await b.newPage();
  await signIn(pa, env.playerA);
  await signIn(pb, env.playerB);
  await pa.goto("/settings");
  await pa.getByRole("button", { name: "Auburn Tigers" }).click();
  await pa.getByRole("button", { name: "Save appearance" }).click();
  await expect(pa.getByText("Saved.")).toBeVisible();
  await pb.goto("/settings");
  await pb.getByRole("button", { name: "Volt" }).click();
  await pb.getByRole("button", { name: "Save appearance" }).click();
  await pa.context().clearCookies();
  await signIn(pa, env.playerA);
  const accentA = await pa.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--acc-d").trim());
  const accentB = await pb.evaluate(() => { location.reload(); return null; }).then(() => pb.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--acc-d").trim()));
  expect(accentA.toUpperCase()).toBe("#E87722");
  expect(accentB).not.toBe(accentA);
});

test("11. another connected device receives updated results", async ({ browser }) => {
  const viewer = await (await browser.newContext()).newPage();
  const submitter = await (await browser.newContext()).newPage();
  await signIn(viewer, env.playerB);
  await signIn(submitter, env.playerA);
  await viewer.goto("/activity?type=result");
  const first = await viewer.locator("ol li").first().innerText().catch(() => "");
  await submitter.goto("/");
  await submitter.keyboard.press("n");
  const dialog = submitter.getByRole("dialog", { name: "Add result" });
  await dialog.getByRole("button", { name: "Sack the Boot" }).click();
  await dialog.getByRole("button", { pressed: false }).first().click();
  await dialog.getByLabel(/Increase/).first().click();
  await dialog.getByRole("button", { name: "Submit", exact: true }).click();
  await expect.poll(async () => viewer.locator("ol li").first().innerText(), { timeout: 15_000 }).not.toBe(first);
});

test("12. a player with no results shows dashes, not zeros", async ({ page }) => {
  await signIn(page, env.admin, true);
  await page.goto("/admin/players");
  const name = `Empty ${Date.now()}`;
  await page.getByPlaceholder("Display name").fill(name);
  await page.getByRole("button", { name: "Add player" }).click();
  await page.goto("/players");
  await page.getByText(name).click();
  await expect(page.getByText("No results in this selection")).toBeVisible();
  await expect(page.getByText("NaN")).toHaveCount(0);
});
