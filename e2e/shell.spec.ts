import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const PHONE = { width: 375, height: 740 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1280, height: 800 };

const topBar = (page: Page) => page.getByRole("navigation", { name: "Main" });
const phoneBar = (page: Page) => page.getByRole("navigation", { name: "Phone" });

const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

const prisma = new PrismaClient({
  datasourceUrl: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL,
});
const WIDE_LOGO = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="60"><rect width="600" height="60"/></svg>'
)}`;
const LONG_NAME = "Grace Community Fellowship Vacation Bible School";

/**
 * The app uses each device's own font, and widths differ. Verdana, and DejaVu Sans
 * on Linux, are about the widest, so a bar that fits in them fits anywhere.
 */
const useWidestFont = (page: Page) =>
  page.addStyleTag({ content: `html { --st-font-sans: Verdana, "DejaVu Sans" !important; }` });

/** Run `check` with other branding, then put back what each church had. */
async function brandedAs(siteName: string, logoUrl: string | null, check: () => Promise<void>) {
  const before = await prisma.appSettings.findMany({ select: { id: true, siteName: true, logoUrl: true } });
  expect(before.length).toBeGreaterThan(0);
  try {
    await prisma.appSettings.updateMany({ data: { siteName, logoUrl } });
    await check();
  } finally {
    for (const { id, ...original } of before) {
      await prisma.appSettings.update({ where: { id }, data: original });
    }
  }
}

test.afterAll(() => prisma.$disconnect());

test.describe("Steward VBS theme", () => {
  test("reaches the page and the shared components", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(topBar(page)).toBeVisible();
    // #FFFBF0 is the VBS page colour; the base theme's differs.
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 251, 240)");
    // The current link's underline is Kingdom Gold, through a Tailwind class from the shared preset.
    await expect(topBar(page).getByRole("link", { name: "Dashboard" })).toHaveCSS(
      "border-bottom-color",
      "rgb(232, 184, 71)"
    );
  });

  test("is pinned to light, because VBS has no dark mode", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("styles buttons for somebody signed out", async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await page.goto("/billing/required");
    await expect(page.getByRole("banner").getByRole("link", { name: "Sign In" })).toHaveCSS(
      "background-color",
      "rgb(232, 184, 71)"
    );
    await context.close();
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("the bottom bar opens the daily pages", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(topBar(page)).toBeHidden();
    await phoneBar(page).getByRole("link", { name: "Check-In" }).click();
    await expect(page).toHaveURL(/\/checkin/);
    await expect(phoneBar(page).getByRole("link", { name: "Check-In" })).toHaveAttribute("aria-current", "page");
  });

  test("More opens the other pages and closes after a choice", async ({ page }) => {
    await page.goto("/checkin");
    await phoneBar(page).getByRole("button", { name: "More" }).click();
    const menu = page.getByRole("dialog", { name: "More" });
    await expect(menu.getByRole("button", { name: "Sign Out" })).toBeVisible();
    await menu.getByRole("link", { name: "Reports" }).click();
    await expect(page).toHaveURL(/\/reports/);
    await expect(menu).toBeHidden();
  });

  test("the bar's targets are big enough to tap", async ({ page }) => {
    await page.goto("/checkin");
    const targets = phoneBar(page).locator("a, button");
    await expect(targets).toHaveCount(4);
    for (const target of await targets.all()) {
      const box = await target.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    }
  });

  test("More marks the page you are on", async ({ page }) => {
    await page.goto("/reports");
    await phoneBar(page).getByRole("button", { name: "More" }).click();
    const menu = page.getByRole("dialog", { name: "More" });
    const colour = (name: string) =>
      menu.getByRole("link", { name }).evaluate((link) => getComputedStyle(link).backgroundColor);
    await expect(menu.getByRole("link", { name: "Reports" })).toHaveAttribute("aria-current", "page");
    expect(await colour("Reports")).not.toBe(await colour("Schedule"));
  });

  test("printing leaves the bar off the paper", async ({ page }) => {
    await page.goto("/reports/enrollment");
    await expect(phoneBar(page)).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(phoneBar(page)).toBeHidden();
  });

  for (const width of [320, 375]) {
    test(`a long name and a wide logo fit at ${width}px, signed in or out`, async ({ page, browser }) => {
      await page.goto("/dashboard");
      await brandedAs(LONG_NAME, WIDE_LOGO, async () => {
        const context = await browser.newContext({
          storageState: { cookies: [], origins: [] },
          viewport: { width, height: 740 },
        });
        const visitor = await context.newPage();
        await visitor.goto("/billing/required");
        await expect(visitor.getByRole("banner").getByRole("link", { name: "Sign In" })).toBeInViewport({ ratio: 1 });
        expect(await scrollsSideways(visitor)).toBe(false);
        await context.close();

        await page.setViewportSize({ width, height: 740 });
        await page.goto("/checkin");
        await expect(phoneBar(page)).toBeVisible();
        expect(await scrollsSideways(page)).toBe(false);
      });
    });
  }

  test("the bar never covers the end of the page", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(phoneBar(page)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const footer = await page.getByRole("contentinfo").boundingBox();
    const bar = await phoneBar(page).boundingBox();
    expect(footer!.y + footer!.height).toBeLessThanOrEqual(bar!.y + 1);
  });
});

test.describe("on a check-in tablet", () => {
  for (const width of [TABLET.width, TABLET.height, 1280]) {
    for (const [church, name, logo] of [
      ["no branding", "Steward · VBS", null],
      ["a long name", LONG_NAME, null],
      ["a long name and a wide logo", LONG_NAME, WIDE_LOGO],
    ] as const) {
      test(`every page fits in the top bar at ${width}px with ${church}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/checkin");
        await brandedAs(name, logo, async () => {
          await page.reload();
          await useWidestFont(page);
          await expect(page.getByRole("banner").getByRole("link", { name })).toBeAttached();
          // Below 1024px, Admin is in the account menu.
          await expect(topBar(page).getByRole("link")).toHaveCount(width < 1024 ? 6 : 7);
          await expect(phoneBar(page)).toBeHidden();
          expect(await scrollsSideways(page)).toBe(false);

          const links = await topBar(page).getByRole("link").all();
          const account = page.getByRole("button", { name: "Account" });
          const boxes = await Promise.all([...links, account].map((item) => item.boundingBox()));
          // In order, with nothing on top of the next, and each link on one line.
          boxes.slice(1).forEach((box, i) => {
            expect(box!.x).toBeGreaterThanOrEqual(boxes[i]!.x + boxes[i]!.width - 1);
            expect(boxes[i]!.height).toBeLessThanOrEqual(57);
          });
        });
      });
    }
  }

  test("an administrator reaches Admin from the account menu", async ({ page }) => {
    await page.setViewportSize(TABLET);
    await page.goto("/checkin");
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("menuitem", { name: "Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });
});

test.describe("on a desktop", () => {
  test.use({ viewport: DESKTOP });

  test("the account menu works from the keyboard", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Account" }).press("Enter");
    await expect(page.getByRole("menu")).toContainText("e2e-admin@vbs-test.local");
    // It is in the top bar at this size, so the menu does not repeat it.
    await expect(page.getByRole("menuitem", { name: "Admin" })).toBeHidden();
    const signOut = page.getByRole("menuitem", { name: "Sign Out" });
    await expect(signOut).toBeVisible();
    expect((await signOut.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
  });

  test("printing leaves the top bar and footer off the paper", async ({ page }) => {
    await page.goto("/reports/enrollment");
    await expect(page.getByRole("banner")).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("header").first()).toBeHidden();
    await expect(page.locator("footer")).toBeHidden();
  });
});
