import Link from "next/link";
import { Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";
import ConfirmButton from "@/components/ConfirmButton";
import PageHeader from "@/components/PageHeader";
import { EmailLink, PersonAvatar, PhoneLink } from "@/components/person";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteTeacher, toggleTeacherStatus } from "./actions";

export default async function TeachersPage() {
  await requireRole("ADMIN");
  const teachers = await prisma.teacher.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: { _count: { select: { students: true } } },
  });

  return (
    <div className="space-y-6">
      <PageHeader level="h2" title="Teachers & Volunteers" description="People who can be assigned to students.">
        <Button asChild className="min-h-11">
          <Link href="/admin/teachers/new">Add Teacher</Link>
        </Button>
      </PageHeader>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Teacher</TableHead>
              <TableHead className="hidden lg:table-cell">Contact</TableHead>
              <TableHead className="hidden sm:table-cell">Students</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {teachers.map((teacher) => (
              <TableRow key={teacher.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <PersonAvatar person={teacher} className="max-sm:hidden" />
                    <div className="min-w-0 wrap-anywhere">
                      <span className="font-medium text-foreground">{teacher.name}</span>
                      {!teacher.isActive && (
                        <Badge variant="secondary" className="ml-2">
                          Inactive
                        </Badge>
                      )}
                      {teacher.bio && <span className="line-clamp-2 text-muted">{teacher.bio}</span>}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  {teacher.email && <EmailLink address={teacher.email} />}
                  {teacher.phone && <PhoneLink number={teacher.phone} />}
                </TableCell>
                <TableCell className="hidden sm:table-cell">{teacher._count.students}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <form action={toggleTeacherStatus.bind(null, teacher.id)}>
                      <Button type="submit" variant="outline" className="min-h-11">
                        {teacher.isActive ? "Deactivate" : "Activate"}
                        <span className="sr-only"> {teacher.name}</span>
                      </Button>
                    </form>
                    <Button asChild variant="outline" className="min-h-11">
                      <Link href={`/admin/teachers/${teacher.id}`}>
                        Edit<span className="sr-only"> {teacher.name}</span>
                      </Link>
                    </Button>
                    {teacher._count.students === 0 && (
                      <ConfirmButton
                        action={deleteTeacher.bind(null, teacher.id)}
                        confirmMessage={`Delete ${teacher.name}? This cannot be undone.`}
                      >
                        Delete<span className="sr-only"> {teacher.name}</span>
                      </ConfirmButton>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {teachers.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted">
                  No teachers yet. Add your first teacher to get started.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
