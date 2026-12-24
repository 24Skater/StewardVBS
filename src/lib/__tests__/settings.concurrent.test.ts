/**
 * Against a real database, because a mock cannot lose a race. Skipped without
 * TEST_DATABASE_URL; CI sets it.
 */
import { describe, it, expect, afterAll } from "vitest";
import { runInOrg } from "../org-context";
import { unscopedPrisma } from "../prisma-unscoped";
import { getSettings, updateSettings } from "../settings";

describe.skipIf(!process.env.TEST_DATABASE_URL)("settings row created by simultaneous requests", () => {
  const orgIds: string[] = [];

  async function newChurch() {
    const slug = `race-${Date.now()}-${orgIds.length}`;
    const org = await unscopedPrisma.org.create({ data: { id: slug, slug, name: slug } });
    orgIds.push(org.id);
    return { orgId: org.id, slug };
  }

  afterAll(async () => {
    await unscopedPrisma.appSettings.deleteMany({ where: { orgId: { in: orgIds } } });
    await unscopedPrisma.org.deleteMany({ where: { id: { in: orgIds } } });
  });

  it("gives every first reader the same row", async () => {
    const church = await newChurch();

    const rows = await runInOrg(church, () => Promise.all(Array.from({ length: 8 }, () => getSettings())));

    expect(new Set(rows.map((row) => row.id)).size).toBe(1);
  });

  it("applies every first save", async () => {
    const church = await newChurch();

    const rows = await runInOrg(church, () =>
      Promise.all(Array.from({ length: 8 }, (_, i) => updateSettings({ siteName: `Name ${i}` })))
    );

    expect(rows.map((row) => row.siteName)).toEqual(rows.map((_, i) => `Name ${i}`));
  });
});
