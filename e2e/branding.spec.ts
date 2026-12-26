import { test, expect, type Page } from "@playwright/test";
import { PrismaClient, type AppSettings } from "@prisma/client";

// Uses storageState: authenticated project depends on auth.setup.ts

const PHONE = { width: 375, height: 740 };
const BLUE = "rgb(29, 78, 216)";
const GOLD = "rgb(232, 184, 71)";
const WHITE = "rgb(255, 255, 255)";
const WARNING_WORDS =
  "Tree nuts, peanuts, sesame and shellfish. Carries two EpiPens in the red pouch of the blue bag.";
const PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="teal"/></svg>')}`;
const RUN = `Brand${Date.now()}`;

const prisma = new PrismaClient({
  datasourceUrl: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL,
});
let before: AppSettings;
let studentId: number;

const signIn = (page: Page) => page.getByRole("banner").getByRole("link", { name: "Sign In" });
const preview = (page: Page) => page.getByTestId("branding-preview");
const save = async (page: Page) => {
  await page.getByRole("button", { name: "Save Settings" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
};
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

/** A picture far bigger than a logo needs to be, drawn by the browser. */
const bigPicture = (page: Page) =>
  page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1600, height: 800 });
    const pen = canvas.getContext("2d")!;
    // Noise, because a PNG of it hardly compresses.
    for (let x = 0; x < 1600; x += 4) {
      for (let y = 0; y < 800; y += 4) {
        pen.fillStyle = `rgb(${(x * 7) % 256} ${(y * 13) % 256} ${(x * y) % 256})`;
        pen.fillRect(x, y, 4, 4);
      }
    }
    return canvas.toDataURL("image/png").split(",")[1];
  });

test.beforeAll(async () => {
  const { orgId, id: eventId } = await prisma.event.findFirstOrThrow({ where: { isActive: true } });
  before = await prisma.appSettings.upsert({ where: { orgId }, update: {}, create: { orgId } });
  const student = await prisma.student.create({
    data: {
      orgId,
      name: `Aoife Maeve O'Brien-Fitzgerald ${RUN}`,
      size: "YM",
      category: "Junior Explorers",
      dateOfBirth: new Date("2017-05-01"),
      profileImage: PHOTO,
      grade: "3rd",
      allergies: WARNING_WORDS,
      medicalNotes: "Asthma. Blue inhaler in the red bag.",
      emergencyContacts: {
        create: [
          { orgId, name: "Grandma Jo", relationship: "Grandmother", phone: "(555) 010-0110", priority: 1 },
          { orgId, name: "Fin O'Brien", relationship: "Uncle", phone: "(555) 010-0123", priority: 2 },
        ],
      },
      events: { create: { orgId, eventId } },
    },
  });
  studentId = student.id;
});

test.afterEach(async () => {
  const { id, ...original } = before;
  await prisma.appSettings.update({ where: { id }, data: original });
});

test.afterAll(async () => {
  await prisma.student.deleteMany({ where: { id: studentId } });
  await prisma.$disconnect();
});

test.describe("an administrator changes the branding", () => {
  test("sees the colour before saving, and everybody sees it after", async ({ page, browser }) => {
    const problems: string[] = [];
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("/admin/settings");
    const button = preview(page).getByText("Check in", { exact: true });
    const saveButton = page.getByRole("button", { name: "Save Settings" });
    await expect(button).toHaveCSS("background-color", GOLD);

    await page.getByLabel("Church Colour", { exact: true }).fill("#1d4ed8");
    await page.getByLabel("Site Name").fill(`Grace ${RUN}`);
    await expect(button).toHaveCSS("background-color", BLUE);
    await expect(button).toHaveCSS("color", WHITE);
    await expect(preview(page)).toContainText(`Grace ${RUN}`);
    // Only the preview so far.
    await expect(saveButton).toHaveCSS("background-color", GOLD);

    await save(page);
    await expect(saveButton).toHaveCSS("background-color", BLUE);
    await expect(page).toHaveTitle(`Grace ${RUN}`);

    const visitor = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await visitor.goto("/billing/required");
    await expect(signIn(visitor)).toHaveCSS("background-color", BLUE);
    await expect(signIn(visitor)).toHaveCSS("color", WHITE);
    // A screen that is not rebuilt yet still has words that can be read.
    await visitor.goto("/auth/forgot-password");
    await expect(visitor.locator('button[type="submit"]')).toHaveCSS("background-color", BLUE);
    await visitor.context().close();
    expect(problems).toEqual([]);
  });

  test("the colour picker and the text box follow each other", async ({ page }) => {
    await page.goto("/admin/settings");
    await page.getByLabel("Pick the church colour").fill("#15803d");
    await expect(page.getByLabel("Church Colour", { exact: true })).toHaveValue("#15803D");
    await page.getByLabel("Church Colour", { exact: true }).fill("#1D4ED8");
    await expect(page.getByLabel("Pick the church colour")).toHaveValue("#1d4ed8");
  });

  test("goes back to VBS gold", async ({ page }) => {
    await prisma.appSettings.update({ where: { id: before.id }, data: { primaryColor: "#1D4ED8" } });
    await page.goto("/admin/settings");
    await expect(page.getByRole("button", { name: "Save Settings" })).toHaveCSS("background-color", BLUE);
    await page.getByRole("button", { name: "Use VBS gold" }).press("Enter");
    // The button has gone, and the keyboard has somewhere to be.
    await expect(page.getByLabel("Pick the church colour")).toBeFocused();
    await save(page);
    await expect(page.getByRole("button", { name: "Save Settings" })).toHaveCSS("background-color", GOLD);
  });

  test("a refused save says why and keeps what was typed", async ({ page }) => {
    await page.goto("/admin/settings");
    await page.getByLabel("Tagline").fill("Growing together");
    // The browser's own check lets this through, so the server has to catch it.
    await page.getByLabel("Website").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Save Settings" }).click();
    await expect(page.getByText("Website must be a web address")).toBeVisible();
    await expect(page.getByLabel("Tagline")).toHaveValue("Growing together");
    expect((await prisma.appSettings.findUniqueOrThrow({ where: { id: before.id } })).tagline).toBe(before.tagline);
  });

  test("a huge logo is made small, and becomes the browser icon", async ({ page }) => {
    await page.goto("/admin/settings");
    const buffer = Buffer.from(await bigPicture(page), "base64");
    await page.getByLabel("Logo file").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer });
    await expect(page.getByAltText("Your logo")).toBeVisible();
    await save(page);

    const { logoUrl } = await prisma.appSettings.findUniqueOrThrow({ where: { id: before.id } });
    expect(logoUrl).toMatch(/^data:image\/png;base64,/);
    expect(logoUrl!.length).toBeLessThanOrEqual(80_000);
    await page.reload();
    const icon = await page.locator('link[rel="icon"]').getAttribute("href");
    const served = await page.request.get(icon!);
    expect(`data:image/png;base64,${(await served.body()).toString("base64")}`).toBe(logoUrl);

    // Saving something else must not lose it.
    await page.getByLabel("Tagline").fill("Still here");
    await save(page);
    expect((await prisma.appSettings.findUniqueOrThrow({ where: { id: before.id } })).logoUrl).toBe(logoUrl);

    await page.getByRole("button", { name: "Remove Logo" }).press("Enter");
    await expect(page.getByRole("button", { name: "Upload a Logo" })).toBeFocused();
    await save(page);
    expect((await prisma.appSettings.findUniqueOrThrow({ where: { id: before.id } })).logoUrl).toBeNull();
  });

  test("a tab left open does not undo another administrator's logo", async ({ page }) => {
    await page.goto("/admin/settings");
    await expect(page.getByRole("button", { name: "Upload a Logo" })).toBeVisible();
    await prisma.appSettings.update({ where: { id: before.id }, data: { logoUrl: PHOTO } });
    for (const tagline of ["One", "Two"]) {
      await page.getByLabel("Tagline").fill(tagline);
      await save(page);
    }
    const now = await prisma.appSettings.findUniqueOrThrow({ where: { id: before.id } });
    expect(now).toMatchObject({ tagline: "Two", logoUrl: PHOTO });
  });

  test("reaches the password page without a save to refresh it first", async ({ page }) => {
    await prisma.appSettings.update({ where: { id: before.id }, data: { primaryColor: "#1D4ED8" } });
    await page.goto("/auth/forgot-password");
    await expect(page.locator('button[type="submit"]')).toHaveCSS("background-color", BLUE);
  });

  test("a file that is not a picture is refused", async ({ page }) => {
    await page.goto("/admin/settings");
    const buffer = Buffer.from("not a picture");
    await page.getByLabel("Logo file").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer });
    await expect(page.getByText("That file could not be used")).toBeVisible();
    await expect(page.getByAltText("Your logo")).toBeHidden();
  });

  test("the form fits on a phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/admin/settings");
    await expect(preview(page)).toBeAttached();
    expect(await scrollsSideways(page)).toBe(false);
    // Wide enough to read a whole colour in.
    const box = await page.getByLabel("Church Colour", { exact: true }).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(160);
  });
});

test.describe("printing a badge", () => {
  const badge = (page: Page) => page.getByRole("article", { name: /^Badge for/ });

  test("is one 4 by 6 inch page for a child with a photo, an allergy and two contacts", async ({ page }) => {
    await prisma.appSettings.update({
      where: { id: before.id },
      data: { primaryColor: "#1D4ED8", churchName: "Grace Community Church", logoUrl: PHOTO },
    });
    await page.goto(`/students/${studentId}/badge`);
    await expect(badge(page)).toContainText("Grandma Jo");
    await expect(badge(page).locator("img")).toHaveCount(2);
    // The photo, not the initial that stands in for it.
    await expect(badge(page).getByText("A", { exact: true })).toHaveCount(0);
    // Each device uses its own font. A badge that fits in the widest fits in any.
    await page.addStyleTag({ content: `html { --st-font-sans: Verdana, "DejaVu Sans" !important; }` });
    const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
    expect(pdf).toMatch(/\/MediaBox \[0 0 288 432\]/);

    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("heading", { name: "Print Badge" })).toBeHidden();
    await expect(page.locator("footer")).toBeHidden();
    const box = await badge(page).boundingBox();
    expect(box!.width).toBeCloseTo(4 * 96, 0);
  });

  test("a long medical note runs on to a second page, whole, with each number beside its name", async ({ page }) => {
    const medicalNotes = "Needs a calm voice and a quiet place to sit. ".repeat(14).trim();
    const original = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    await prisma.student.update({ where: { id: studentId }, data: { medicalNotes } });
    await page.goto(`/students/${studentId}/badge`);
    await expect(badge(page)).toContainText(medicalNotes);
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
    const contact = badge(page).getByText("Fin O'Brien").locator("..");
    await expect(contact).toContainText("(555) 010-0123");
    await expect(contact).toHaveCSS("break-inside", "avoid");
    await prisma.student.update({ where: { id: studentId }, data: { medicalNotes: original.medicalNotes } });
  });

  test("wears the church's colour, but never on the allergy", async ({ page }) => {
    const allergy = page.getByText(`Allergies: ${WARNING_WORDS}`).locator("..");
    const colour = () => allergy.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.goto(`/students/${studentId}/badge`);
    const inGold = await colour();

    await prisma.appSettings.update({ where: { id: before.id }, data: { primaryColor: "#1D4ED8" } });
    await page.reload();
    await expect(badge(page).locator("header")).toHaveCSS("background-color", BLUE);
    await expect(badge(page).locator("header")).toHaveCSS("color", WHITE);
    // Browsers leave backgrounds off paper unless told, and white words with them.
    await expect(badge(page).locator("header")).toHaveCSS("print-color-adjust", "exact");
    expect(await colour()).toBe(inGold);
  });

  test("fits on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(`/students/${studentId}/badge`);
    await expect(badge(page)).toBeVisible();
    expect(await scrollsSideways(page)).toBe(false);
  });
});
