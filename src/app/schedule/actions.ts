"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getActiveEvent } from "@/lib/event";
import { requireRole } from "@/lib/auth";
import { ValidationError } from "@/lib/errors";
import { scheduleSessionSchema } from "@/lib/validation";
import { verifySessionAccess, validateId } from "@/lib/resource-access";
import { MAX_FUTURE_YEARS } from "@/lib/constants";
import { requireOrgId } from "@/lib/org-resolve";
import { sentenceIfRefused } from "@/lib/team";

const NOT_STAFF = "You can no longer change the schedule, so nothing was changed.";

export async function createSession(formData: FormData): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    await requireRole("STAFF");
    const event = await getActiveEvent();

    const validation = scheduleSessionSchema.safeParse({ ...Object.fromEntries(formData), eventId: event.id });
    if (!validation.success) {
      throw new ValidationError("Something is missing or too long. Check the title, times and notes.");
    }

    const { title, start, end, location, group, notes } = validation.data;
    if (end <= start) throw new ValidationError("End time must be after start time.");
    if (end > new Date(new Date().getFullYear() + MAX_FUTURE_YEARS, 11, 31)) {
      throw new ValidationError(`Session dates cannot be more than ${MAX_FUTURE_YEARS} years in the future.`);
    }

    await prisma.scheduleSession.create({
      data: {
        orgId: await requireOrgId(),
        title,
        start,
        end,
        location: location || null,
        group: group || null,
        notes: notes || null,
        eventId: event.id,
      },
    });
    revalidatePath("/schedule");
  }, NOT_STAFF);
}

export async function deleteSession(sessionId: number): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    await requireRole("STAFF");

    // Validate and verify access (IDOR protection)
    const id = validateId(sessionId, "Session");
    await verifySessionAccess(id);

    await prisma.scheduleSession.delete({ where: { id } });
    revalidatePath("/schedule");
  }, NOT_STAFF);
}
