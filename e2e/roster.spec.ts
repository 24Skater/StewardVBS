import { test, expect, type Locator, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

// Uses storageState: authenticated project depends on auth.setup.ts

const PHONE = { width: 375, height: 740 };
const SMALLEST_TAP = 44;

const RUN = `Roster${Date.now()}`;
const CATEGORY = `${RUN} Group`;
const ALLERGIC = `Aoife O'Brien ${RUN}`;
const PLAIN = `Ben ${RUN}`;
const THIRD = `Cy ${RUN}`;
const ALLERGY =
  "Tree nuts, peanuts, sesame and shellfish. Carries two EpiPens in the red pouch of the blue bag. Call 911 first, then the parents, then the church office.";

const prisma = new PrismaClient({
  datasourceUrl: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL,
});
const ids: Record<string, number> = {};

const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

const useWidestFont = (page: Page) =>
  page.addStyleTag({ content: `html { --st-font-sans: Verdana, "DejaVu Sans" !important; }` });

async function expectTappable(target: Locator) {
  const box = await target.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(SMALLEST_TAP);
}

/** True when the browser is drawing less of the text than there is. */
const isCutOff = (target: Locator) =>
  target.evaluate((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);

test.beforeAll(async () => {
  const event = await prisma.event.findFirstOrThrow({ where: { isActive: true } });
  const { orgId } = event;
  await prisma.studentCategory.create({ data: { orgId, name: CATEGORY } });
  const people = [
    { name: ALLERGIC, allergies: ALLERGY, emergencyContact: "Grandma Jo", emergencyPhone: "555-0110" },
    { name: PLAIN },
    { name: THIRD },
  ];
  for (const person of people) {
    const { id } = await prisma.student.create({
      data: {
        orgId,
        size: "YM",
        category: CATEGORY,
        ...person,
        events: { create: { orgId, eventId: event.id } },
      },
    });
    ids[person.name] = id;
  }
});

test.beforeEach(async () => {
  await prisma.attendance.deleteMany({ where: { student: { category: CATEGORY } } });
});

test.afterAll(async () => {
  await prisma.student.deleteMany({ where: { category: CATEGORY } });
  await prisma.studentCategory.deleteMany({ where: { name: CATEGORY } });
  await prisma.$disconnect();
});

test.describe("checking children in on a phone", () => {
  test.use({ viewport: PHONE });

  const card = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

  test("shows the whole allergy without a tap or a hover", async ({ page }) => {
    await page.goto(`/checkin?q=${RUN}`);
    await useWidestFont(page);
    const allergy = card(page, ALLERGIC).getByText(ALLERGY);

    await expect(allergy).toBeVisible();
    expect(await isCutOff(allergy)).toBe(false);
    await expect(card(page, PLAIN)).not.toContainText("Alert");
  });

  test("checks a child in with one tap, and shows it", async ({ page }) => {
    await page.goto(`/checkin?q=${RUN}`);
    const button = card(page, ALLERGIC).getByRole("button", { name: `Check In ${ALLERGIC}` });
    await expectTappable(button);

    await button.click();

    await expect(card(page, ALLERGIC)).toContainText("Present");
    await expect(button).toHaveCount(0);
    await expect(card(page, ALLERGIC)).toContainText(ALLERGY);
    await expect(card(page, PLAIN).getByRole("button")).toBeVisible();
    expect(await prisma.attendance.count({ where: { studentId: ids[ALLERGIC] } })).toBe(1);
  });

  test("finds a child by typing, without a button to press", async ({ page }) => {
    await page.goto("/checkin");
    await page.getByLabel("Search name").pressSequentially(`Ben ${RUN}`);

    await expect(card(page, PLAIN)).toBeVisible();
    await expect(card(page, ALLERGIC)).toHaveCount(0);
  });

  test("keeps the name typed when a category is chosen straight after", async ({ page }) => {
    await page.goto("/checkin");
    await page.getByLabel("Search name").fill(`Ben ${RUN}`);
    await page.getByLabel("Category").selectOption(CATEGORY);

    await expect(card(page, PLAIN)).toBeVisible();
    await expect(card(page, THIRD)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get("q")).toBe(`Ben ${RUN}`);
  });

  test("Reset empties every filter on screen as well as in the address", async ({ page }) => {
    await page.goto(`/checkin?q=${RUN}&category=${encodeURIComponent(CATEGORY)}`);
    await expect(page.getByLabel("Category")).toHaveValue(CATEGORY);

    await page.getByRole("button", { name: "Reset" }).click();

    await expect(page).toHaveURL(/\/checkin\??$/);
    await expect(page.getByLabel("Search name")).toHaveValue("");
    await expect(page.getByLabel("Category")).toHaveValue("");
  });
});

test.describe("attendance on a phone", () => {
  test.use({ viewport: PHONE });

  test("shows who came, and Undo takes one of them back", async ({ page }) => {
    const { orgId, eventId } = await prisma.studentEvent.findFirstOrThrow({ where: { studentId: ids[PLAIN] } });
    for (const name of [PLAIN, THIRD]) {
      await prisma.attendance.create({ data: { orgId, eventId, studentId: ids[name] } });
    }
    await page.goto(`/attendance?q=${RUN}`);
    await useWidestFont(page);
    const undo = page.getByRole("button", { name: `Undo check-in for ${PLAIN}` });
    await expectTappable(undo);
    await undo.scrollIntoViewIfNeeded();
    // Inside the screen, not somewhere off to the right.
    await expect(undo).toBeInViewport({ ratio: 1 });

    await undo.click();

    await expect(page.getByRole("link", { name: PLAIN })).toHaveCount(0);
    await expect(page.getByRole("link", { name: THIRD })).toBeVisible();
  });
});

test.describe("the attendance date", () => {
  test("can be cleared and retyped without jumping to today", async ({ page }) => {
    await page.goto("/attendance?date=2026-06-02");
    const date = page.getByLabel("Date");
    await date.fill("");
    await expect(page).toHaveURL(/\/attendance\?$|\/attendance$/);
    await expect(date).toHaveValue("");

    await date.fill("2026-06-03");
    await expect(page).toHaveURL(/date=2026-06-03/);
    await expect(date).toHaveValue("2026-06-03");
  });

  test("goes back to today, with the other filters, from the menu or Reset", async ({ page }) => {
    const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
    const filtered = `/attendance?date=2026-06-02&q=${RUN}&category=${encodeURIComponent(CATEGORY)}`;
    const leave = [
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Attendance" }),
      page.getByRole("button", { name: "Reset" }),
    ];
    for (const control of leave) {
      await page.goto(filtered);
      await expect(page.getByLabel("Date")).toHaveValue("2026-06-02");
      await control.click();
      await expect(page.getByLabel("Date")).toHaveValue(today);
      await expect(page.getByLabel("Search name")).toHaveValue("");
      await expect(page.getByLabel("Category")).toHaveValue("");
    }
  });
});

test.describe("students on a phone", () => {
  test.use({ viewport: PHONE });

  test("can turn the page, and keeps the search", async ({ page }) => {
    await page.goto(`/students?q=${RUN}&pageSize=2`);
    await expect(page.getByText("Showing 1 to 2 of 3")).toBeVisible();
    const next = page.getByRole("link", { name: "Next" });
    await expectTappable(next);

    await next.click();

    await expect(page.getByText("Showing 3 to 3 of 3")).toBeVisible();
    await expect(page.getByRole("link", { name: THIRD })).toBeVisible();
  });

  test("a name opens the profile, with help to hand", async ({ page }) => {
    await page.goto(`/students?q=${RUN}`);
    const name = page.getByRole("link", { name: ALLERGIC });
    await expectTappable(name);
    await name.click();

    await expect(page.getByRole("heading", { level: 1, name: ALLERGIC })).toBeVisible();
    await expect(page.getByText(ALLERGY)).toBeVisible();
    const call = page.getByRole("link", { name: "555-0110" });
    await expect(call).toHaveAttribute("href", "tel:555-0110");
    await expectTappable(call);
  });

  test("no screen scrolls sideways or reports an error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
    page.on("console", (line) => line.type() === "error" && errors.push(`${page.url()}: ${line.text()}`));
    const profile = `/students/${ids[ALLERGIC]}`;
    const screens = [
      `/checkin?q=${RUN}`,
      `/attendance?q=${RUN}`,
      `/students?q=${RUN}`,
      "/students/new",
      "/students/import",
      profile,
      ...["edit", "parents", "emergency", "teachers", "events"].map((page) => `${profile}/${page}`),
    ];
    for (const screen of screens) {
      await page.goto(screen);
      await expect(page.locator("h1")).toBeVisible();
      await useWidestFont(page);
      expect(await scrollsSideways(page), `${screen} scrolls sideways`).toBe(false);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("student records", () => {
  test("adding a student saves what was typed and opens the profile", async ({ page }) => {
    await page.goto("/students/new");
    await page.getByLabel("Full Name").fill(`Eve D'Arcy ${RUN}`);
    await page.getByLabel("Category/Group").selectOption(CATEGORY);
    await page.getByLabel("Date of Birth").fill("2017-03-09");
    await page.getByLabel("Allergies").fill("Bee stings");
    await page.getByLabel(/Photo consent granted/).check();
    await page.getByRole("button", { name: "Add Student" }).click();

    await expect(page.getByRole("heading", { level: 1, name: `Eve D'Arcy ${RUN}` })).toBeVisible();
    await expect(page.getByText("Bee stings")).toBeVisible();
    await expect(page.getByText("3/9/2017")).toBeVisible();
    const saved = await prisma.student.findFirstOrThrow({ where: { name: `Eve D'Arcy ${RUN}` } });
    expect(saved).toMatchObject({ photoConsent: true, size: "YM", allergies: "Bee stings" });
  });

  test("edits keep what was not touched", async ({ page }) => {
    await page.goto(`/students/${ids[ALLERGIC]}/edit`);
    await page.getByLabel("Grade/Year").fill("4th Grade");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await page.waitForURL(new RegExp(`/students/${ids[ALLERGIC]}$`));

    const student = await prisma.student.findUniqueOrThrow({ where: { id: ids[ALLERGIC] } });
    expect(student).toMatchObject({
      name: ALLERGIC,
      grade: "4th Grade",
      allergies: ALLERGY,
      category: CATEGORY,
      size: "YM",
      emergencyPhone: "555-0110",
    });
  });

  test("a managed emergency contact takes over from the one on the form", async ({ page }) => {
    await page.goto(`/students/${ids[ALLERGIC]}/emergency`);
    await expect(page.getByText("Grandma Jo, 555-0110 is on the student form")).toBeVisible();

    await page.getByLabel("Contact Name").fill("Uncle Ray");
    await page.getByLabel("Phone Number").fill("555-0150");
    await page.getByRole("button", { name: "Add Emergency Contact" }).click();
    await expect(page.getByRole("link", { name: "555-0150" })).toBeVisible();

    await page.goto(`/students/${ids[ALLERGIC]}`);
    await expect(page.getByText("1. Uncle Ray")).toBeVisible();
    await expect(page.getByText("Grandma Jo")).toHaveCount(0);
  });

  test("a removed parent does not come back unexplained from the student form", async ({ page }) => {
    const id = ids[THIRD];
    const { orgId } = await prisma.student.update({ where: { id }, data: { parentName: "Rick Vale" } });
    await prisma.studentParent.create({ data: { orgId, studentId: id, name: "Rick Vale" } });
    page.on("dialog", (dialog) => dialog.accept());

    await page.goto(`/students/${id}/parents`);
    await page.getByRole("button", { name: "Remove Rick Vale" }).click();
    await expect(page.getByText("Rick Vale is on the student form")).toBeVisible();

    await page.getByRole("link", { name: "Edit the student form" }).click();
    await page.getByLabel("Parent/Guardian Name").fill("");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await page.waitForURL(new RegExp(`/students/${id}$`));
    await expect(page.getByText("No parents/guardians added yet.")).toBeVisible();
    await expect(page.getByText("Rick Vale")).toHaveCount(0);
  });

  test("imports a file chosen from the keyboard", async ({ page }) => {
    await page.goto("/students/import");
    const picker = page.locator('input[type="file"]');
    await picker.focus();
    await expect(picker).toBeFocused();
    await picker.setInputFiles({
      name: "students.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`name,category\nDee ${RUN},${CATEGORY}\n,${CATEGORY}\n`),
    });
    await page.getByRole("button", { name: "Import Students" }).click();

    await expect(page.getByText(/1 created, 0 skipped/)).toBeVisible();
    await expect(page.getByRole("cell", { name: `Dee ${RUN}` })).toBeVisible();
  });
});
