import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import { ValidationError } from "@/lib/errors";
import { auditLog } from "@/lib/audit-log";
import DeleteButton from "@/components/DeleteButton";
import ImageUpload from "@/components/ImageUpload";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import StudentFields from "@/components/StudentFields";
import { Users, ShieldAlert, GraduationCap } from "lucide-react";
import { Button } from "@steward-apps/ui";
import { validateId } from "@/lib/resource-access";

async function updateStudent(id: number, formData: FormData) {
  "use server";
  const session = await requireRole("STAFF");
  id = validateId(id, "Student");

  const student = await prisma.student.findUnique({
    where: { id },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new ValidationError("Student not found");
  }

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
  const profileImageUrl = formData.get("profileImageUrl")?.toString() || null;

  if (!name || name.length === 0) throw new ValidationError("Student name is required");
  if (name.length > 100) throw new ValidationError("Name must be 100 characters or less");
  if (!category) throw new ValidationError("Category is required");

  await prisma.student.update({
    where: { id },
    data: {
      name,
      category,
      size,
      grade,
      dateOfBirth,
      profileImageUrl,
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
    action: "STUDENT_UPDATED",
    resourceType: "Student",
    resourceId: String(id),
    details: { name, category },
  });

  revalidatePath(`/students/${id}`);
  redirect(`/students/${id}`);
}

async function deleteStudent(id: number) {
  "use server";
  const session = await requireRole("ADMIN");
  id = validateId(id, "Student");

  const student = await prisma.student.findUnique({
    where: { id },
    select: { id: true, name: true },
  });

  if (!student) {
    throw new ValidationError("Student not found");
  }

  await prisma.student.delete({ where: { id } });

  await auditLog({
    userId: session.user.id,
    action: "STUDENT_DELETED",
    resourceType: "Student",
    resourceId: String(id),
    details: { name: student.name },
  });

  revalidatePath("/students");
  redirect("/students");
}

type Props = { params: Promise<{ id: string }> };

export default async function EditStudentPage({ params }: Props) {
  await requireRole("STAFF");

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (Number.isNaN(id)) return notFound();

  const student = await prisma.student.findUnique({
    where: { id },
  });

  if (!student) return notFound();

  const categories = await getCategories();

  const updateAction = updateStudent.bind(null, id);
  const deleteAction = deleteStudent.bind(null, id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit Student"
        description={student.name}
        back={{ href: `/students/${id}`, label: "Back to profile" }}
      />

      <form action={updateAction} className="space-y-6">
        <StudentFields student={student} categories={categories}>
          <Section title="Profile Photo">
            <ImageUpload name="profileImageUrl" currentImage={student.profileImageUrl} />
          </Section>

          <Section title="Manage Related Information">
            <div className="grid gap-3 sm:grid-cols-3">
              <Button asChild variant="outline" className="min-h-11">
                <Link href={`/students/${id}/parents`}>
                  <Users aria-hidden /> Parents/Guardians
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11">
                <Link href={`/students/${id}/emergency`}>
                  <ShieldAlert aria-hidden /> Emergency Contacts
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11">
                <Link href={`/students/${id}/teachers`}>
                  <GraduationCap aria-hidden /> Assigned Teachers
                </Link>
              </Button>
            </div>
          </Section>
        </StudentFields>

        <div className="flex gap-3">
          <Button type="submit" className="min-h-11">Save Changes</Button>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={`/students/${id}`}>Cancel</Link>
          </Button>
        </div>
      </form>

      <Section title="Danger Zone" tone="danger">
        <p className="mb-4 text-sm text-foreground">
          Deleting this student will also remove all their attendance and payment records. This cannot be undone.
        </p>
        <DeleteButton
          action={deleteAction}
          confirmMessage={`Are you sure you want to delete ${student.name}? This will remove all their records and cannot be undone.`}
        >
          Delete Student
        </DeleteButton>
      </Section>
    </div>
  );
}
