import { notFound } from "next/navigation";
import Link from "next/link";
import { Card } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import ImageUpload from "@/components/ImageUpload";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import TeacherFields from "../TeacherFields";
import { updateTeacher } from "../actions";

const SHOWN_STUDENTS = 10;

type Props = { params: Promise<{ id: string }> };

export default async function EditTeacherPage({ params }: Props) {
  await requireRole("ADMIN");
  const id = Number((await params).id);
  if (Number.isNaN(id)) return notFound();

  const teacher = await prisma.teacher.findUnique({
    where: { id },
    include: {
      students: { include: { student: { select: { id: true, name: true } } }, take: SHOWN_STUDENTS },
      _count: { select: { students: true } },
    },
  });
  if (!teacher) return notFound();

  const unseen = teacher._count.students - teacher.students.length;

  return (
    <div className="space-y-6">
      <PageHeader level="h2" title={`Edit ${teacher.name}`} />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <Card className="p-4 sm:p-6 lg:col-span-2">
          <ActionForm action={updateTeacher.bind(null, id)} submitLabel="Save Changes" doneHref="/admin/teachers">
            <ImageUpload name="profileImageUrl" currentImage={teacher.profileImageUrl} />
            <TeacherFields teacher={teacher} />
          </ActionForm>
        </Card>

        <Section title="Assigned Students">
          {teacher.students.length === 0 && <p className="text-sm text-muted">No students assigned yet.</p>}
          <ul>
            {teacher.students.map(({ id: assignment, role, student }) => (
              <li key={assignment}>
                <Link
                  href={`/students/${student.id}`}
                  className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm font-medium text-link hover:underline"
                >
                  {student.name}
                  {role && <span className="font-normal text-muted">{role}</span>}
                </Link>
              </li>
            ))}
          </ul>
          {unseen > 0 && <p className="mt-2 text-sm text-muted">and {unseen} more</p>}
        </Section>
      </div>
    </div>
  );
}
