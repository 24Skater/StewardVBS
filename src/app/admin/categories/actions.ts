"use server";

import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit-log";
import { requireRole } from "@/lib/auth";
import { createCategory, deleteCategory, getCategoryById, updateCategory } from "@/lib/categories";
import { MAX_CATEGORY_NAME_LENGTH, MAX_DESCRIPTION_LENGTH, MAX_CATEGORY_ORDER } from "@/lib/constants";
import { ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { validateId } from "@/lib/resource-access";
import { sentenceIfRefused } from "@/lib/team";

async function eventIdFrom(form: FormData): Promise<number | null> {
  const chosen = form.get("eventId")?.toString();
  if (!chosen) return null;
  const id = validateId(chosen, "Event");
  if (!(await prisma.event.findUnique({ where: { id } }))) throw new ValidationError("Event not found");
  return id;
}

async function readCategory(form: FormData, exceptId?: number) {
  const name = form.get("name")?.toString().trim();
  const description = form.get("description")?.toString().trim() || null;
  const color = form.get("color")?.toString().trim() || null;
  const order = Number(form.get("order") || 0);

  if (!name) throw new ValidationError("Name is required");
  if (name.length > MAX_CATEGORY_NAME_LENGTH) {
    throw new ValidationError(`Name must be ${MAX_CATEGORY_NAME_LENGTH} characters or less`);
  }
  if (description && description.length > MAX_DESCRIPTION_LENGTH) {
    throw new ValidationError(`Description must be ${MAX_DESCRIPTION_LENGTH} characters or less`);
  }
  if (color && !/^#[0-9A-Fa-f]{6}$/.test(color)) {
    throw new ValidationError("Color must be a # and six letters or numbers");
  }
  if (!Number.isInteger(order) || order < 0 || order > MAX_CATEGORY_ORDER) {
    throw new ValidationError(`Order must be a whole number between 0 and ${MAX_CATEGORY_ORDER}`);
  }

  const eventId = await eventIdFrom(form);
  const taken = await prisma.studentCategory.findFirst({ where: { name, eventId, NOT: { id: exceptId } } });
  if (taken) throw new ValidationError(`There is already a category called ${name}`);
  return { name, description, color, order, eventId };
}

export async function addCategory(form: FormData): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const { description, color, ...rest } = await readCategory(form);
    const category = await createCategory({
      ...rest,
      description: description ?? undefined,
      color: color ?? undefined,
    });
    await auditLog({
      userId: session.user.id,
      action: "CATEGORY_CREATED",
      resourceType: "Category",
      resourceId: String(category.id),
      details: { name: rest.name, eventId: rest.eventId },
    });
    revalidatePath("/admin/categories");
  });
}

export async function saveCategory(id: number, form: FormData): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const categoryId = validateId(id, "Category");
    if (!(await getCategoryById(categoryId))) throw new ValidationError("Category not found");
    const details = await readCategory(form, categoryId);
    await updateCategory(categoryId, details);
    await auditLog({
      userId: session.user.id,
      action: "CATEGORY_UPDATED",
      resourceType: "Category",
      resourceId: String(categoryId),
      details: { name: details.name, eventId: details.eventId },
    });
    revalidatePath("/admin/categories");
  });
}

export async function removeCategory(id: number): Promise<string | undefined> {
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    const categoryId = validateId(id, "Category");
    const category = await getCategoryById(categoryId);
    if (!category) throw new ValidationError("Category not found");
    await deleteCategory(categoryId);
    await auditLog({
      userId: session.user.id,
      action: "CATEGORY_DELETED",
      resourceType: "Category",
      resourceId: String(categoryId),
      details: { name: category.name },
    });
    revalidatePath("/admin/categories");
  });
}
