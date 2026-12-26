"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit-log";
import { requireRole } from "@/lib/auth";
import { MAX_THEME_LENGTH, MAX_YEAR, MIN_YEAR } from "@/lib/constants";
import { ValidationError } from "@/lib/errors";
import { requireOrgId } from "@/lib/org-resolve";
import { prisma } from "@/lib/prisma";
import { validateId } from "@/lib/resource-access";
import { sentenceIfRefused } from "@/lib/team";

function dayFrom(form: FormData, name: string, label: string): Date | null {
  const typed = form.get(name)?.toString();
  if (!typed) return null;
  const day = new Date(typed);
  if (isNaN(day.getTime())) throw new ValidationError(`${label} is not a real date`);
  return day;
}

function readEvent(form: FormData) {
  const year = Number(form.get("year"));
  const theme = form.get("theme")?.toString().trim() || null;
  const startDate = dayFrom(form, "startDate", "Start date");
  const endDate = dayFrom(form, "endDate", "End date");

  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
    throw new ValidationError(`Year must be between ${MIN_YEAR} and ${MAX_YEAR}`);
  }
  if (startDate && endDate && endDate < startDate) {
    throw new ValidationError("End date must be on or after the start date");
  }
  if (theme && theme.length > MAX_THEME_LENGTH) {
    throw new ValidationError(`Theme must be ${MAX_THEME_LENGTH} characters or less`);
  }
  return { year, theme, startDate, endDate, isActive: form.get("setActive") === "on" };
}

type Change = Parameters<Extract<Parameters<typeof prisma.$transaction>[0], (tx: never) => unknown>>[0];

const mustBeFreeYear = async (tx: Change, year: number, exceptId?: number) => {
  const taken = await tx.event.findFirst({ where: { year, NOT: { id: exceptId } } });
  if (taken) throw new ValidationError(`There is already an event for ${year}`);
};

/**
 * One change to a church's events at a time, all of it or none. Two administrators
 * who each activate a different event would otherwise switch both off.
 */
async function changeEvents<T>(change: (tx: Change) => Promise<T>): Promise<T> {
  const orgId = await requireOrgId();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`events:${orgId}`}))`;
    return change(tx);
  });
}

const makeOthersInactive = (tx: Change, id: number) =>
  tx.event.updateMany({ where: { NOT: { id } }, data: { isActive: false } });

/** The active event is behind every screen. */
const refreshEverything = () => revalidatePath("/", "layout");

export async function createEvent(form: FormData): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const details = readEvent(form);
    const orgId = await requireOrgId();

    const event = await changeEvents(async (tx) => {
      await mustBeFreeYear(tx, details.year);
      const created = await tx.event.create({ data: { orgId, ...details } });
      if (details.isActive) await makeOthersInactive(tx, created.id);
      return created;
    });

    await auditLog({
      userId: session.user.id,
      action: "EVENT_CREATED",
      resourceType: "Event",
      resourceId: String(event.id),
      details: { year: details.year, theme: details.theme, isActive: details.isActive },
    });
    refreshEverything();
  });
}

export async function updateEvent(id: number, form: FormData): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const eventId = validateId(id, "Event");
    const details = readEvent(form);

    await changeEvents(async (tx) => {
      if (!(await tx.event.findUnique({ where: { id: eventId } }))) throw new ValidationError("Event not found");
      await mustBeFreeYear(tx, details.year, eventId);
      await tx.event.update({ where: { id: eventId }, data: details });
      if (details.isActive) await makeOthersInactive(tx, eventId);
    });

    await auditLog({
      userId: session.user.id,
      action: "EVENT_UPDATED",
      resourceType: "Event",
      resourceId: String(eventId),
      details: { year: details.year, theme: details.theme, isActive: details.isActive },
    });
    refreshEverything();
  });
}

export async function setActiveEvent(id: number): Promise<void> {
  await requireRole("ADMIN");
  const eventId = validateId(id, "Event");
  await changeEvents(async (tx) => {
    await tx.event.update({ where: { id: eventId }, data: { isActive: true } });
    await makeOthersInactive(tx, eventId);
  });
  refreshEverything();
}

export async function deleteEvent(id: number): Promise<void> {
  const session = await requireRole("ADMIN");
  const eventId = validateId(id, "Event");
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { year: true, theme: true } });
  if (!event) throw new ValidationError("Event not found");

  await prisma.event.delete({ where: { id: eventId } });
  await auditLog({
    userId: session.user.id,
    action: "EVENT_DELETED",
    resourceType: "Event",
    resourceId: String(eventId),
    details: event,
  });
  refreshEverything();
  redirect("/admin/events");
}
