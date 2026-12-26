import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import PageHeader from "@/components/PageHeader";
import {
  Badge,
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@steward-apps/ui";
import { requireOrgId } from "@/lib/org-resolve";
import { validateId } from "@/lib/resource-access";

type Props = { params: Promise<{ id: string }> };

async function toggleEnrollment(studentId: number, eventId: number, enrolled: boolean) {
  "use server";
  await requireRole("STAFF");
  studentId = validateId(studentId, "Student");
  eventId = validateId(eventId, "Event");

  if (enrolled) {
    await prisma.studentEvent.deleteMany({ where: { studentId, eventId } });
  } else {
    await prisma.studentEvent.upsert({
      where: { studentId_eventId: { studentId, eventId } },
      create: { orgId: await requireOrgId(), studentId, eventId },
      update: {},
    });
  }

  revalidatePath(`/students/${studentId}/events`);
  revalidatePath(`/students/${studentId}`);
}

export default async function StudentEventsPage({ params }: Props) {
  await requireRole("STAFF");

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (Number.isNaN(id)) return notFound();

  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      events: { select: { eventId: true } },
    },
  });
  if (!student) return notFound();

  const allEvents = await prisma.event.findMany({
    orderBy: { year: "desc" },
    include: {
      _count: { select: { attendances: true } },
    },
  });

  const enrolledIds = new Set(student.events.map((e) => e.eventId));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Event Enrollment"
        description={student.name}
        back={{ href: `/students/${id}`, label: "Back to profile" }}
      />

      {allEvents.length === 0 ? (
        <Card className="space-y-4 p-6">
          <p className="text-sm text-muted">No events have been created yet.</p>
          <Button asChild className="min-h-11">
            <Link href="/admin/events/new">Create First Event</Link>
          </Button>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Total Attendances</TableHead>
                <TableHead>Enrolled</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {allEvents.map((event) => {
                const enrolled = enrolledIds.has(event.id);
                const toggle = toggleEnrollment.bind(null, id, event.id, enrolled);
                return (
                  <TableRow key={event.id} className={enrolled ? "bg-surface-muted" : ""}>
                    <TableCell>
                      <p className="font-medium text-foreground">
                        {event.year}
                        {event.theme && <span className="text-muted"> – {event.theme}</span>}
                      </p>
                      {event.startDate && (
                        <p className="text-xs text-muted">
                          {new Date(event.startDate).toLocaleDateString()} –{" "}
                          {event.endDate ? new Date(event.endDate).toLocaleDateString() : "?"}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={event.isActive ? "success" : "outline"}>
                        {event.isActive ? "Active" : "Past"}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-muted sm:table-cell">
                      {event._count.attendances} check-ins
                    </TableCell>
                    <TableCell>
                      <form action={toggle}>
                        <Button
                          type="submit"
                          variant={enrolled ? "outline" : "primary"}
                          className={enrolled ? "min-h-11 text-danger" : "min-h-11"}
                        >
                          {enrolled ? "Remove" : "Enroll"}
                          <span className="sr-only"> {event.year}</span>
                        </Button>
                      </form>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
