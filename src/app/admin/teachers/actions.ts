"use server";

import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit-log";
import { requireRole } from "@/lib/auth";
import { ValidationError } from "@/lib/errors";
import { requireOrgId } from "@/lib/org-resolve";
import { prisma } from "@/lib/prisma";
import { validateId } from "@/lib/resource-access";
import { sentenceIfRefused } from "@/lib/team";

function readTeacher(form: FormData) {
  const words = (name: string) => form.get(name)?.toString().trim() || null;
  const name = words("name");
  if (!name) throw new ValidationError("Name is required");
  return { name, email: words("email"), phone: words("phone"), bio: words("bio") };
}

const record = (userId: string, teacherId: number, details: Record<string, unknown>) =>
  auditLog({ userId, action: "SETTINGS_UPDATED", resourceType: "Teacher", resourceId: String(teacherId), details });

export async function createTeacher(form: FormData): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const details = readTeacher(form);
    const teacher = await prisma.teacher.create({ data: { orgId: await requireOrgId(), ...details } });
    await record(session.user.id, teacher.id, { created: details.name });
    revalidatePath("/admin/teachers");
  });
}

export async function updateTeacher(id: number, form: FormData): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const teacherId = validateId(id, "Teacher");
    const details = readTeacher(form);
    const profileImageUrl = form.get("profileImageUrl")?.toString() || null;
    await prisma.teacher.update({ where: { id: teacherId }, data: { ...details, profileImageUrl } });
    await record(session.user.id, teacherId, { updated: details.name });
    revalidatePath("/admin/teachers");
  });
}

export async function toggleTeacherStatus(id: number): Promise<void> {
  const session = await requireRole("ADMIN");
  const teacherId = validateId(id, "Teacher");
  const teacher = await prisma.teacher.findUnique({ where: { id: teacherId } });
  if (!teacher) return;

  const isActive = !teacher.isActive;
  await prisma.teacher.update({ where: { id: teacherId }, data: { isActive } });
  await record(session.user.id, teacherId, { isActive });
  revalidatePath("/admin/teachers");
}

export async function deleteTeacher(id: number): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const teacherId = validateId(id, "Teacher");
    const teacher = await prisma.teacher.findUnique({
      where: { id: teacherId },
      select: { name: true, _count: { select: { students: true } } },
    });
    if (!teacher) return;
    if (teacher._count.students > 0) throw new ValidationError(`${teacher.name} still has students assigned`);

    await prisma.teacher.delete({ where: { id: teacherId } });
    await record(session.user.id, teacherId, { deleted: teacher.name });
    revalidatePath("/admin/teachers");
  });
}
