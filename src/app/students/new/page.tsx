import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import { ValidationError } from "@/lib/errors";
import { auditLog } from "@/lib/audit-log";
import PageHeader from "@/components/PageHeader";
import StudentFields from "@/components/StudentFields";
import { Button } from "@steward-apps/ui";
import { requireOrgId } from "@/lib/org-resolve";

async function createStudent(formData: FormData) {
  "use server";
  const session = await requireRole("STAFF");

  const name = formData.get("name")?.toString().trim();
  const category = formData.get("category")?.toString().trim();
  const size = formData.get("size")?.toString().trim() || "YM";
  const grade = formData.get("grade")?.toString().trim() || null;
  const dateOfBirthInput = formData.get("dateOfBirth")?.toString();
  const dateOfBirth = dateOfBirthInput ? new Date(dateOfBirthInput) : null;

  const parentName = formData.get("parentName")?.toString().trim() || null;
  const parentPhone = formData.get("parentPhone")?.toString().trim() || null;
  const parentEmail = formData.get("parentEmail")?.toString().trim() || null;

  const emergencyContact = formData.get("emergencyContact")?.toString().trim() || null;
  const emergencyPhone = formData.get("emergencyPhone")?.toString().trim() || null;
  const emergencyRelationship = formData.get("emergencyRelationship")?.toString().trim() || null;

  const allergies = formData.get("allergies")?.toString().trim() || null;
  const medicalNotes = formData.get("medicalNotes")?.toString().trim() || null;
  const photoConsent = formData.get("photoConsent") === "on";
  const notes = formData.get("notes")?.toString().trim() || null;

  if (!name || name.length === 0) throw new ValidationError("Student name is required");
  if (name.length > 100) throw new ValidationError("Name must be 100 characters or less");
  if (!category) throw new ValidationError("Category is required");

  const student = await prisma.student.create({
    data: {
      orgId: await requireOrgId(),
      name,
      category,
      size,
      grade,
      dateOfBirth,
      parentName,
      parentPhone,
      parentEmail,
      emergencyContact,
      emergencyPhone,
      emergencyRelationship,
      allergies,
      medicalNotes,
      photoConsent,
      notes,
    },
  });

  await auditLog({
    userId: session.user.id,
    action: "STUDENT_CREATED",
    resourceType: "Student",
    resourceId: String(student.id),
    details: { name, category },
  });

  revalidatePath("/students");
  redirect(`/students/${student.id}`);
}

export default async function NewStudentPage() {
  await requireRole("STAFF");

  const categories = await getCategories();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add New Student"
        description="Add a student to your roster, then assign them to events from their profile"
        back={{ href: "/students", label: "Back to list" }}
      />

      <form action={createStudent} className="space-y-6">
        <StudentFields categories={categories}>
          <p className="text-sm text-muted">Profile photo can be uploaded after the student is created.</p>
        </StudentFields>

        <div className="flex gap-3">
          <Button type="submit" className="min-h-11">Add Student</Button>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/students">Cancel</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}
