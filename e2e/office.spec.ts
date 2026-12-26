import { readFile } from "node:fs/promises";
import { test, expect, type Download, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { loginAs, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD } from "./helpers/auth";

// Uses storageState: authenticated project depends on auth.setup.ts

const PHONE = { width: 375, height: 740 };
const RUN = `Office${Date.now()}`;
const PRESENT = `Ada ${RUN}`;
const ABSENT = `Ben "Benny" ${RUN}`;
const GROUP = `Explorers ${RUN}`;
/** A year no other test uses. */
const YEAR = 2089;

const prisma = new PrismaClient({
  datasourceUrl: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL,
});

const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
const report = (page: Page) => page.getByRole("region", { name: "Report" });
const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });
const contentsOf = async (download: Download) => readFile((await download.path())!, "utf8");
const refusal = (page: Page) => page.getByRole("main").getByRole("alert");

test.beforeAll(async () => {
  const { orgId, id: eventId } = await prisma.event.findFirstOrThrow({ where: { isActive: true } });
  await prisma.studentCategory.create({ data: { orgId, name: GROUP, color: "#1D4ED8" } });
  const add = (name: string, more = {}) =>
    prisma.student.create({
      data: { orgId, name, size: "YM", category: GROUP, events: { create: { orgId, eventId } }, ...more },
    });
  await add(PRESENT, {
    allergies: "Tree nuts",
    dateOfBirth: new Date("2017-05-01"),
    attendances: { create: { orgId, eventId } },
  });
  await add(ABSENT);
});

test.afterAll(async () => {
  await prisma.student.deleteMany({ where: { name: { contains: RUN } } });
  await prisma.studentCategory.deleteMany({ where: { name: { contains: RUN } } });
  await prisma.teacher.deleteMany({ where: { name: { contains: RUN } } });
  await prisma.scheduleSession.deleteMany({ where: { title: { contains: RUN } } });
  await prisma.event.deleteMany({ where: { year: YEAR } });
  await prisma.$disconnect();
});

test.describe("The student report", () => {
  test("lists the children with the details asked for, and exports them", async ({ page }) => {
    await page.goto("/reports/students");
    await page.getByLabel("Category", { exact: true }).first().selectOption(GROUP);
    await page.getByRole("checkbox", { name: "Allergies" }).check();
    await page.getByRole("checkbox", { name: "Date of Birth" }).check();
    await page.getByRole("button", { name: "Generate Report" }).click();

    await expect(report(page).getByRole("heading")).toHaveText(`2 students: ${GROUP}`);
    await expect(row(page, PRESENT)).toContainText("Tree nuts");
    await expect(row(page, PRESENT)).toContainText("5/1/2017");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      report(page).getByRole("button", { name: "Export CSV" }).click(),
    ]);
    const csv = await contentsOf(download);
    expect(csv).toContain("Name,Category,Shirt Size,Date of Birth,Allergies");
    // Quotes in a name used to break the row.
    expect(csv).toContain(`"Ben ""Benny"" ${RUN}"`);
  });

  test("disappears when the choices change, so it is never read as the answer to them", async ({ page }) => {
    await page.goto("/reports/students");
    await page.getByRole("button", { name: "Generate Report" }).click();
    await expect(report(page)).toBeVisible();
    await page.getByRole("checkbox", { name: "Grade" }).check();
    await expect(report(page)).toBeHidden();
  });

  test("drops an answer that arrives after the choices changed", async ({ page }) => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/reports/students*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/reports/students");
    await page.getByRole("button", { name: "Generate Report" }).click();
    await page.getByLabel("Category", { exact: true }).first().selectOption(GROUP);
    const arrived = page.waitForResponse("**/api/reports/students*");
    answer();
    await (await arrived).finished();
    await expect(page.getByRole("button", { name: "Generate Report" })).toBeEnabled();
    await expect(report(page)).toHaveCount(0);
  });

  test("says so when it fails, and works on the next try", async ({ page }) => {
    await page.route("**/api/reports/students*", (route) => route.fulfill({ status: 500, body: "{}" }), { times: 1 });
    await page.goto("/reports/students");
    await page.getByRole("button", { name: "Generate Report" }).click();
    await expect(refusal(page)).toContainText("The report could not be made");
    await page.getByRole("button", { name: "Generate Report" }).click();
    await expect(report(page)).toBeVisible();
    await expect(refusal(page)).toHaveCount(0);
  });
});

test.describe("The attendance report", () => {
  test("shows who came today and who did not", async ({ page }) => {
    await page.goto("/reports/attendance");
    await page.getByLabel("Category", { exact: true }).selectOption(GROUP);
    await page.getByRole("button", { name: "Generate Report" }).click();
    await expect(row(page, PRESENT)).toContainText("Present");
    await expect(row(page, RUN).filter({ hasText: "Ben" })).toContainText("Absent");
    await expect(report(page)).toContainText("50%");

    await page.getByLabel("Show").selectOption("absent");
    await expect(row(page, PRESENT)).toHaveCount(0);
    await expect(row(page, RUN)).toHaveCount(1);
  });

  test("leaves its own controls off the paper", async ({ page }) => {
    await page.goto("/reports/attendance");
    await page.getByRole("button", { name: "Generate Report" }).click();
    await expect(report(page)).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Generate Report" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Export CSV" })).toBeHidden();
    await expect(row(page, PRESENT)).toBeVisible();
  });
});

test("the enrollment report downloads as a spreadsheet", async ({ page }) => {
  await page.goto("/reports/enrollment");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^enrollment_\d{4}\.csv$/);
  expect(await contentsOf(download)).toContain(PRESENT);
});

test.describe("A refused save", () => {
  test("says why and keeps what was typed", async ({ page }) => {
    const { year } = await prisma.event.findFirstOrThrow({ where: { isActive: true } });
    await page.goto("/admin/events/new");
    await page.getByLabel("Year").fill(String(year));
    await page.getByLabel("Theme").fill("Kept words");
    await page.getByRole("button", { name: /Create|Add/ }).click();
    await expect(refusal(page)).toContainText(`There is already an event for ${year}`);
    await expect(page.getByLabel("Theme")).toHaveValue("Kept words");

    await page.getByLabel("Year").fill(String(YEAR));
    await page.getByRole("button", { name: /Create|Add/ }).click();
    await expect(page).toHaveURL(/\/admin\/events$/);
    await expect(row(page, "Kept words")).toBeVisible();
    // Not made active, so the church's event is still the one in use.
    expect((await prisma.event.findFirstOrThrow({ where: { isActive: true } })).year).toBe(year);
  });

  test("is explained when the connection drops", async ({ page }) => {
    await page.goto("/admin/teachers/new");
    await page.getByLabel("Name").fill(`Lost ${RUN}`);
    await page.route("**/admin/teachers/new", (route) => route.abort());
    await page.getByRole("button", { name: "Add Teacher" }).click();
    await expect(refusal(page)).toContainText("Nothing was saved");
    await expect(page.getByLabel("Name")).toHaveValue(`Lost ${RUN}`);
  });
});

test("a teacher can be added, deactivated and deleted", async ({ page }) => {
  const name = `Pat ${RUN}`;
  await page.goto("/admin/teachers/new");
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Add Teacher" }).click();
  await expect(page).toHaveURL(/\/admin\/teachers$/);

  await page.getByRole("button", { name: `Deactivate ${name}` }).click();
  await expect(row(page, name)).toContainText("Inactive");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await expect(row(page, name)).toHaveCount(0);
});

test("a category's colour can be picked or typed", async ({ page }) => {
  await page.goto("/admin/categories/new");
  await page.getByLabel("Name").fill(`Painted ${RUN}`);
  await page.getByLabel("Pick the color").fill("#1d4ed8");
  await expect(page.locator("input[name=color]")).toHaveValue("#1D4ED8");
  await page.getByRole("button", { name: /Create|Add/ }).click();
  await expect(row(page, `Painted ${RUN}`)).toBeVisible();
});

test("a session can be added and deleted, and the form is ready for the next", async ({ page }) => {
  const title = `Songs ${RUN}`;
  await page.goto("/schedule");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Starts").fill("2026-06-15T09:45");
  await page.getByLabel("Ends").fill("2026-06-15T09:00");
  await page.getByLabel("Group").selectOption(GROUP);
  await page.getByRole("button", { name: "Add Session" }).click();
  await expect(refusal(page)).toContainText("End time must be after start time");
  await expect(page.getByLabel("Title")).toHaveValue(title);

  await page.getByLabel("Ends").fill("2026-06-15T10:30");
  await page.getByRole("button", { name: "Add Session" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("");
  await expect(row(page, title)).toContainText(/9:45\sAM – 10:30\sAM/);

  await page.goto("/reports/schedule");
  await expect(page.getByRole("heading", { name: "Monday, June 15, 2026" })).toBeVisible();
  await page.goto("/schedule");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Delete ${title}` }).click();
  await expect(row(page, title)).toHaveCount(0);
});

test("every column of a full report fits on the paper", async ({ page }) => {
  // The width of a Letter page inside its margins.
  await page.setViewportSize({ width: 720, height: 960 });
  await page.goto("/reports/students");
  await page.getByRole("button", { name: "Select All" }).click();
  await page.getByRole("button", { name: "Generate Report" }).click();
  await expect(report(page).getByRole("columnheader")).toHaveCount(18);
  await page.emulateMedia({ media: "print" });
  const edges = await report(page)
    .getByRole("table")
    .evaluate((table) => [table.getBoundingClientRect().right, table.parentElement!.getBoundingClientRect().right]);
  expect(edges[0]).toBeLessThanOrEqual(edges[1] + 1);
});

test.describe("Signed in as somebody else", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  const emailOf = (role: string) => `${role}-${RUN}@example.org`.toLowerCase();

  test.beforeAll(async () => {
    // The test administrator's password, so that nothing here needs to make one.
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: TEST_ADMIN_EMAIL },
      include: { memberships: true },
    });
    for (const role of ["STAFF", "VIEWER"] as const) {
      await prisma.user.create({
        data: {
          email: emailOf(role),
          password: admin.password,
          emailVerified: new Date(),
          memberships: { create: { orgId: admin.memberships[0].orgId, role } },
        },
      });
    }
  });
  test.afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: RUN.toLowerCase() } } });
  });

  test("a viewer sees the numbers, and no child's name", async ({ page }) => {
    await loginAs(page, emailOf("VIEWER"), TEST_ADMIN_PASSWORD);
    await page.goto("/dashboard");
    await expect(page.getByText("Students Enrolled")).toBeVisible();
    await expect(page.getByText(RUN).filter({ hasText: /Ada|Ben/ })).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link")).toHaveCount(0);
    expect((await page.request.get("/api/reports/students?eventId=1")).status()).toBe(403);
    expect((await page.request.get("/attendance/export")).status()).toBe(403);
  });

  test("a role that was changed still shows after it is saved", async ({ page }) => {
    await loginAs(page, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);
    await page.goto("/admin/users");
    const role = page.getByLabel(`Role for ${emailOf("VIEWER")}`);
    page.on("dialog", (dialog) => dialog.accept());
    for (const next of ["STAFF", "VIEWER"]) {
      const saved = page.waitForResponse((response) => response.request().method() === "POST");
      await role.selectOption(next);
      await (await saved).finished();
      await page.waitForTimeout(300); // The reset this guards against comes after the answer.
      await expect(role).toHaveValue(next);
    }
  });

  test("staff can add a session, but cannot open the admin panel", async ({ page }) => {
    await loginAs(page, emailOf("STAFF"), TEST_ADMIN_PASSWORD);
    await page.goto("/schedule");
    await expect(page.getByRole("button", { name: "Add Session" })).toBeVisible();
    await page.goto("/admin/events");
    await expect(page.getByRole("link", { name: "Create New Event" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Events" })).toHaveCount(0);
  });
});

test("the home page has the one header and footer, and one way to the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.getByRole("link", { name: "Go to Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
});

test.describe("On a phone", () => {
  test.use({ viewport: PHONE });

  for (const path of [
    "/",
    "/dashboard",
    "/schedule",
    "/reports",
    "/reports/students",
    "/reports/attendance",
    "/reports/enrollment",
    "/reports/schedule",
    "/admin",
    "/admin/events",
    "/admin/events/new",
    "/admin/categories",
    "/admin/categories/new",
    "/admin/teachers",
    "/admin/teachers/new",
    "/admin/users",
    "/admin/integrations/google-forms",
    "/billing/required",
  ]) {
    test(`${path} fits, with one main heading`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      expect(await scrollsSideways(page)).toBe(false);
    });
  }

  test("a report with every column scrolls inside itself, not the page", async ({ page }) => {
    await page.goto("/reports/students");
    await page.getByRole("button", { name: "Select All" }).click();
    await page.getByRole("button", { name: "Generate Report" }).click();
    await expect(report(page).getByRole("columnheader")).toHaveCount(18);
    expect(await scrollsSideways(page)).toBe(false);
  });
});
