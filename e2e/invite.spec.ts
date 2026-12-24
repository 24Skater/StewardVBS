import { test, expect, type Page } from "@playwright/test";

// CI sets no mail server, so these cover what an administrator sees then.

async function invite(page: Page, email: string) {
  await page.goto("/admin/users/invite");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Email Address").press("Enter");
}

const address = () => `invitee-${Date.now()}@example.org`;

test("says nothing was emailed, keeps the link and confirms the copy", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const email = address();
  await invite(page, email);

  const result = page.getByRole("status").filter({ hasText: "emailed" });
  await expect(result).toContainText(`not emailed to ${email}`);
  await expect(result).toContainText("email is not set up");
  await expect(page.getByText("An unexpected error occurred")).toHaveCount(0);
  await expect(page.getByLabel("Email Address")).toHaveValue("");

  const link = await page.getByLabel("Invitation link").inputValue();
  expect(link).toContain("/auth/register?token=");
  await page.getByRole("button", { name: "Copy link" }).press("Enter");
  await expect(result).toContainText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
});

test("sends a pending invitation again with the same link", async ({ page }) => {
  const email = address();
  await invite(page, email);
  const link = await page.getByLabel("Invitation link").inputValue();

  await page.reload();
  await page.getByRole("button", { name: `Send again to ${email}` }).press("Enter");

  await expect(page.getByRole("status").filter({ hasText: email })).toContainText("not emailed");
  await expect(page.getByLabel("Invitation link")).toHaveValue(link);
});

async function resendThenFindRow(page: Page) {
  const email = address();
  await invite(page, email);
  await expect(page.getByLabel("Invitation link")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: `Send again to ${email}` }).click();
  await expect(page.getByLabel("Invitation link")).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  return { email, cancel: page.getByRole("row").filter({ hasText: email }).getByRole("button", { name: "Cancel" }) };
}

test("cancelling takes the dead link off the page", async ({ page }) => {
  const { email, cancel } = await resendThenFindRow(page);
  await cancel.click();
  await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(0);
  await expect(page.getByLabel("Invitation link")).toHaveCount(0);
});

test("says when a cancel fails", async ({ page }) => {
  const { cancel } = await resendThenFindRow(page);
  await page.route("**/api/admin/invite?id=*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await cancel.click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not cancel" })).toBeVisible();
});
