import { test, expect, type Browser, type Page } from "@playwright/test";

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
  await expect(result).toContainText("Copied");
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

test("says so when the invitation was used before it was cancelled", async ({ page }) => {
  const { email, cancel } = await resendThenFindRow(page);
  // Somebody else's cancel, which this page has not heard of.
  const id = await page.evaluate(async (wanted) => {
    const { invitations } = await (await fetch("/api/admin/invite")).json();
    return invitations.find((invitation: { email: string }) => invitation.email === wanted).id;
  }, email);
  await page.request.delete(`/api/admin/invite?id=${id}`);

  await cancel.click();
  await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: `Could not cancel the invitation for ${email}` })).toBeVisible();
});

test("selects the link when the browser will not copy it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await invite(page, address());
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Not copied. It is selected: copy it yourself.")).toBeVisible();
  const link = page.getByLabel("Invitation link");
  const selected = await link.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart!, input.selectionEnd!));
  expect(selected).toBe(await link.inputValue());
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

/** Invites somebody, then registers and signs them in from a browser of their own. */
async function joinTeam(page: Page, browser: Browser, role: "VIEWER" | "ADMIN", client: string) {
  const email = address();
  await page.goto("/admin/users/invite");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Role").selectOption(role);
  await page.getByLabel("Email Address").press("Enter");
  const link = await page.getByLabel("Invitation link").inputValue();

  // An address of its own: the register spec uses up the shared rate limit.
  const theirs = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    extraHTTPHeaders: { "x-forwarded-for": client },
  });
  const invitee = await theirs.newPage();
  await invitee.goto(new URL(link).pathname + new URL(link).search);
  await invitee.fill("#password", "Invitee1pass");
  await invitee.fill("#confirmPassword", "Invitee1pass");
  await invitee.getByRole("button", { name: "Create account" }).click();
  await invitee.waitForURL(/registered=true/);
  await invitee.fill('input[name="email"]', email);
  await invitee.fill('input[name="password"]', "Invitee1pass");
  await invitee.click('button[type="submit"]');
  await invitee.waitForURL((url) => !url.pathname.startsWith("/auth"));
  return { email, theirs, invitee };
}

test("an invited viewer can be removed, and then sees only the page that says to ask", async ({
  page,
  browser,
}) => {
  const { email, theirs, invitee } = await joinTeam(page, browser, "VIEWER", "203.0.113.36");

  await page.goto("/admin/users");
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Remove ${email}` }).press("Enter");
  await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(0);

  for (const path of ["/dashboard", "/students", "/students/new", "/checkin", "/attendance", "/schedule", "/reports", "/admin/users"]) {
    const response = await invitee.goto(path);
    expect(response?.status(), path).toBeLessThan(400);
    await expect(invitee, path).toHaveURL(/invitation-needed/);
  }
  await invitee.setViewportSize({ width: 320, height: 640 });
  const overflow = await invitee.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await theirs.close();
});

test("an administrator removed in the meantime is told so, not shown an error", async ({ page, browser }) => {
  const { email, theirs, invitee } = await joinTeam(page, browser, "ADMIN", "203.0.113.37");
  await invitee.goto("/admin/users");

  await page.goto("/admin/users");
  page.on("dialog", (dialog) => dialog.accept());
  invitee.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Remove ${email}` }).press("Enter");
  await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(0);

  await invitee.getByRole("button", { name: "Remove e2e-admin@vbs-test.local" }).press("Enter");
  await expect(invitee.getByRole("alert").filter({ hasText: "no longer an administrator" })).toBeVisible();
  await theirs.close();
});
