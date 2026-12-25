import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { TEST_ADMIN_EMAIL } from "./helpers/auth";

/** An invitation as an administrator would make it, and the page its link opens. */
async function openInvitation(page: Page) {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL,
  });
  const token = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    const { userId, orgId } = await prisma.membership.findFirstOrThrow({
      where: { user: { email: TEST_ADMIN_EMAIL } },
    });
    await prisma.invitation.create({
      data: {
        orgId,
        token,
        email: `${token}@example.org`,
        role: "VIEWER",
        invitedBy: userId,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
  } finally {
    await prisma.$disconnect();
  }
  await page.goto(`/auth/register?token=${token}`);
}

async function submit(page: Page, password: string) {
  await page.fill("#password", password);
  await page.fill("#confirmPassword", password);
  await page.getByRole("button", { name: "Create account" }).click();
}

test.describe("Registration flow", () => {
  test("without an invitation, says to ask an administrator", async ({ page }) => {
    await page.goto("/auth/register");
    await expect(page).toHaveURL(/invitation-needed/);
    await expect(page.getByRole("heading", { name: "You need an invitation" })).toBeVisible();
    await expect(page.locator('input[name="password"]')).toHaveCount(0);
  });

  test("renders the register form for an invitation", async ({ page }) => {
    await openInvitation(page);
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page.locator("#password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
  });

  test("shows validation error for weak password", async ({ page }) => {
    await openInvitation(page);
    await submit(page, "weakpassword");
    await expect(page.getByText(/must contain uppercase/i)).toBeVisible();
  });

  test("shows error for invalid email", async ({ request }) => {
    const res = await request.post("/api/auth/register", {
      data: { email: "not-an-email", password: "StrongPass1" },
    });
    expect(res.status()).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("Invalid email address");
  });

  test("rate limiting returns 429 after 10 rapid API requests", async ({
    request,
  }) => {
    const email = `rl-test-${Date.now()}@example.com`;
    const results: number[] = [];

    for (let i = 0; i < 12; i++) {
      const res = await request.post("/api/auth/register", {
        data: { email, password: "StrongPass1" },
      });
      results.push(res.status());
    }

    // At some point we must get a 429
    expect(results).toContain(429);
  });
});
