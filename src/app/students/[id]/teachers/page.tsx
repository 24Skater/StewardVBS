import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { ValidationError } from "@/lib/errors";
import ConfirmButton from "@/components/ConfirmButton";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { PersonAvatar } from "@/components/person";
import { SelectField } from "@/components/form-fields";
import { Button } from "@steward-apps/ui";
import { requireOrgId } from "@/lib/org-resolve";
import { validateId } from "@/lib/resource-access";

async function assignTeacher(studentId: number, formData: FormData) {
  "use server";
  await requireRole("STAFF");
  studentId = validateId(studentId, "Student");

  const teacherIdInput = formData.get("teacherId")?.toString();
  const teacherId = teacherIdInput ? Number(teacherIdInput) : null;
  const role = formData.get("role")?.toString().trim() || null;

  if (!teacherId) {
    throw new ValidationError("Please select a teacher");
  }

  // Check if already assigned
  const existing = await prisma.studentTeacher.findUnique({
    where: {
      studentId_teacherId: { studentId, teacherId },
    },
  });

  if (existing) {
    throw new ValidationError("This teacher is already assigned to this student");
  }

  await prisma.studentTeacher.create({
    data: {
      orgId: await requireOrgId(),
      studentId,
      teacherId,
      role,
    },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath(`/students/${studentId}/teachers`);
}

async function unassignTeacher(assignmentId: number, studentId: number) {
  "use server";
  await requireRole("STAFF");
  assignmentId = validateId(assignmentId, "Assignment");
  studentId = validateId(studentId, "Student");

  await prisma.studentTeacher.delete({
    where: { id: assignmentId },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath(`/students/${studentId}/teachers`);
}

const ROLES = ["Primary Teacher", "Assistant", "Small Group Leader", "Buddy", "Special Needs Support"];

type Props = { params: Promise<{ id: string }> };

export default async function TeachersPage({ params }: Props) {
  await requireRole("STAFF");

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (Number.isNaN(id)) return notFound();

  const [student, allTeachers] = await Promise.all([
    prisma.student.findUnique({
      where: { id },
      include: {
        teachers: {
          include: { teacher: true },
          orderBy: { assignedAt: "desc" },
        },
      },
    }),
    prisma.teacher.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    }),
  ]);

  if (!student) return notFound();

  // Get list of already assigned teacher IDs
  const assignedTeacherIds = new Set(student.teachers.map((t) => t.teacherId));
  const availableTeachers = allTeachers.filter((t) => !assignedTeacherIds.has(t.id));

  const assignAction = assignTeacher.bind(null, id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assigned Teachers"
        description={`Manage teacher assignments for ${student.name}`}
        back={{ href: `/students/${id}`, label: "Back to Profile" }}
      >
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/admin/teachers">Manage Teachers</Link>
        </Button>
      </PageHeader>

      {student.teachers.length > 0 && (
        <Section title="Current Teachers">
          <ul className="divide-y divide-border">
            {student.teachers.map(({ id: assignmentId, role, teacher }) => (
              <li key={assignmentId} className="flex items-center gap-3 py-3">
                <PersonAvatar person={teacher} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{teacher.name}</p>
                  {role && <p className="text-sm text-foreground">{role}</p>}
                  {teacher.email && <p className="break-all text-sm text-muted">{teacher.email}</p>}
                </div>
                <ConfirmButton
                  action={unassignTeacher.bind(null, assignmentId, id)}
                  confirmMessage={`Remove ${teacher.name} from ${student.name}?`}
                >
                  Remove<span className="sr-only"> {teacher.name}</span>
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Assign Teacher">
        {availableTeachers.length > 0 ? (
          <form action={assignAction} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField name="teacherId" label="Select Teacher" required>
                <option value="">Choose a teacher...</option>
                {availableTeachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacher.name}
                  </option>
                ))}
              </SelectField>
              <SelectField name="role" label="Role/Responsibility">
                <option value="">Select...</option>
                {ROLES.map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </SelectField>
            </div>
            <Button type="submit" className="min-h-11">Assign Teacher</Button>
          </form>
        ) : allTeachers.length === 0 ? (
          <div className="space-y-4">
            <p className="text-muted">No teachers available.</p>
            <Button asChild className="min-h-11">
              <Link href="/admin/teachers/new">Add First Teacher</Link>
            </Button>
          </div>
        ) : (
          <p className="text-muted">All available teachers are already assigned to this student.</p>
        )}
      </Section>
    </div>
  );
}
