import { expect, type Page } from "@playwright/test";

export const env = {
  admin: { email: process.env.E2E_ADMIN_EMAIL ?? "", password: process.env.E2E_ADMIN_PASSWORD ?? "" },
  playerA: { email: process.env.E2E_PLAYER_A_EMAIL ?? "", password: process.env.E2E_PLAYER_A_PASSWORD ?? "" },
  playerB: { email: process.env.E2E_PLAYER_B_EMAIL ?? "", password: process.env.E2E_PLAYER_B_PASSWORD ?? "" },
};
export const configured = Boolean(process.env.E2E_BASE_URL && env.admin.email && env.playerA.email && env.playerB.email);

export async function signIn(page: Page, who: { email: string; password: string }, admin = false) {
  await page.goto(admin ? "/admin/login" : "/login");
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/login/);
}
