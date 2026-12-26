import { randomBytes } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { TEST_ADMIN_EMAIL } from "./helpers/auth";

// Public: nobody is signed in. An address of its own, so other specs' limits do not count here.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "203.0.113.55" } });

const PHONE = { width: 320, height: 640 };
const RUN = `signin-${Date.now()}`;
const OLD = "Old1password";
const NEW = "New2password";
const prisma = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL });

const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const inOneHour = () => new Date(Date.now() + 60 * 60 * 1000);

/** A person of this church with a password, and the church. */
async function member(name: string) {
  const { userId: invitedBy, orgId } = await prisma.membership.findFirstOrThrow({
    where: { user: { email: TEST_ADMIN_EMAIL } },
  });
  const { default: bcrypt } = await import("bcryptjs");
  const user = await prisma.user.create({
    data: {
      email: `${RUN}-${name}@example.org`,
      password: await bcrypt.hash(OLD, 4),
      emailVerified: new Date(),
    },
  });
  return { user, orgId, invitedBy };
}

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: false }).last().fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test.afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: RUN } } });
  await prisma.invitation.deleteMany({ where: { email: { startsWith: RUN } } });
  await prisma.$disconnect();
});

test("every page fits a phone, with one heading and no menu", async ({ page }) => {
  await page.setViewportSize(PHONE);
  for (const path of ["signin", "error?error=Verification", "verify", "forgot-password", "reset-password/x", "invitation-needed"]) {
    await page.goto(`/auth/${path}`);
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1);
    await expect(page.getByRole("main"), path).toHaveCount(1);
    await expect(page.getByRole("banner"), path).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("a reset link sets the new password, once", async ({ page }) => {
  const { user, orgId } = await member("reset");
  await prisma.membership.create({ data: { userId: user.id, orgId, role: "VIEWER" } });
  const token = randomBytes(32).toString("hex");
  await prisma.passwordResetToken.create({ data: { userId: user.id, token, expiresAt: inOneHour() } });
  const open = () => page.goto(`/auth/reset-password/${token}`);
  const choose = async (password: string, again = password) => {
    await page.getByLabel("New password").fill(password);
    await page.getByLabel("Confirm password").fill(again);
    await page.getByRole("button", { name: "Reset password" }).click();
  };

  await open();
  await choose(NEW, "Different3");
  await expect(alert(page)).toContainText("Passwords do not match");
  await expect(page.getByLabel("New password")).toHaveValue(NEW);

  await choose(NEW);
  await expect(alert(page)).toContainText("Your password is changed");
  expect(page.url()).not.toContain(NEW);

  await signIn(page, user.email, OLD);
  await expect(alert(page).filter({ hasText: "Invalid email or password" })).toBeVisible();
  await signIn(page, user.email, NEW);
  await page.waitForURL(/\/dashboard/);

  await page.context().clearCookies();
  await open();
  await choose("Third3password");
  await expect(alert(page)).toContainText("Invalid or expired reset token");
});

test("somebody with an account joins with the password they have", async ({ page }) => {
  const { user, orgId, invitedBy } = await member("join");
  const token = `${RUN}-token`;
  await prisma.invitation.create({
    data: { orgId, token, email: user.email, role: "VIEWER", invitedBy, expiresAt: inOneHour() },
  });
  await page.goto(`/auth/register?token=${token}`);
  await page.getByText("I already have an account").click();
  const join = page.getByRole("button", { name: "Join with this account" });

  await page.getByLabel("Your current password").fill("Wrong1password");
  await join.click();
  await expect(alert(page)).toContainText("does not match");

  await page.getByLabel("Your current password").fill(OLD);
  await join.click();
  await expect(alert(page)).toContainText("You have joined");
  await signIn(page, user.email, OLD);
  await page.waitForURL(/\/dashboard/);
});

test("choosing an emailed link keeps the address, and says the link was sent", async ({ page }) => {
  // The test server has no mail, so it hides this choice: show it as one with mail would.
  await page.route("**/auth/signin", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('emailLinks\\":false', 'emailLinks\\":true');
    await route.fulfill({ response, body });
  });
  await page.route("**/api/auth/signin/email**", (route) =>
    route.fulfill({ json: { url: "http://localhost:3000/auth/verify" } }));
  await page.goto("/auth/signin");
  const ways = page.getByRole("group", { name: "How to sign in" });
  await page.getByLabel("Email address").fill("ada@example.org");
  await ways.getByRole("button", { name: "Emailed link" }).click();
  await expect(page.getByLabel("Email address")).toHaveValue("ada@example.org");
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(alert(page)).toContainText("Check your email for a sign-in link");
});

test("too many wrong passwords says how long to wait", async ({ page }) => {
  await page.goto("/auth/signin");
  const email = `${RUN}-locked@example.org`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const answered = page.waitForResponse((response) => response.url().includes("check-lockout"));
    await signIn(page, email, `Wrong${attempt}password`);
    await answered;
  }
  await expect(alert(page)).toContainText("Wait 15 minutes");
});

test("a password typed before the page is ready does not end up in the address", async ({ browser }) => {
  // No scripts at all is the slowest page there can be.
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/auth/signin");
  await signIn(page, `${RUN}-early@example.org`, OLD);
  await page.waitForLoadState();
  expect(page.url()).not.toContain(OLD);
  await context.close();
});
