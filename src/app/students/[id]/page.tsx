import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { emergencyContactsOf, parentsOf } from "@/lib/student-contacts";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { PersonAvatar } from "@/components/person";
import { checkInAction, togglePaidAction } from "./actions";
import { Tag } from "lucide-react";
import { Button, Badge } from "@steward-apps/ui";
import {
  AttendanceSummary,
  Details,
  EmergencyContacts,
  MedicalInformation,
  Parents,
  PaymentStatus,
  Schedule,
  Teachers,
} from "./profile-sections";

type Props = { params: Promise<{ id: string }> };

export default async function StudentProfile({ params }: Props) {
  await requireRole("STAFF");

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (Number.isNaN(id)) return notFound();

  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      parents: { orderBy: { isPrimary: "desc" } },
      emergencyContacts: { orderBy: { priority: "asc" } },
      teachers: {
        include: { teacher: true },
        orderBy: { assignedAt: "desc" },
      },
      events: {
        include: { event: true },
        orderBy: { enrolledAt: "desc" },
      },
    },
  });
  if (!student) return notFound();

  // Get active event for check-in context (optional — may not exist)
  let activeEvent: { id: number; year: number; theme: string | null } | null = null;
  try {
    activeEvent = await prisma.event.findFirst({ where: { isActive: true }, select: { id: true, year: true, theme: true } });
  } catch { /* no active event */ }

  const activeEventId = activeEvent?.id;

  const [attendanceRecords, payment, schedule, allAttendance] = await Promise.all([
    activeEventId
      ? prisma.attendance.findMany({
          where: { studentId: id, eventId: activeEventId },
          orderBy: { date: "desc" },
          take: 10,
        })
      : Promise.resolve([]),
    activeEventId
      ? prisma.payment.findFirst({ where: { studentId: id, eventId: activeEventId } })
      : Promise.resolve(null),
    activeEventId
      ? prisma.scheduleSession.findMany({
          where: {
            eventId: activeEventId,
            OR: [{ group: student.category }, { group: null }, { group: "" }],
          },
          orderBy: { start: "asc" },
        })
      : Promise.resolve([]),
    prisma.attendance.findMany({
      where: { studentId: id },
      include: { event: true },
      orderBy: { date: "desc" },
    }),
  ]);

  const paid = Boolean(payment);

  // Bind server actions
  const checkInBound = checkInAction.bind(null, id);
  const togglePaidBound = togglePaidAction.bind(null, id);

  // Calculate age if DOB is available
  const age = student.dateOfBirth
    ? Math.floor((Date.now() - new Date(student.dateOfBirth).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    : null;

  const eventName = activeEvent
    ? ` • Active event: ${activeEvent.year}${activeEvent.theme ? ` – ${activeEvent.theme}` : ""}`
    : "";

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <PersonAvatar person={student} className="size-16 text-2xl sm:size-20" />
        <div className="min-w-0 flex-1">
          <PageHeader
            title={student.name}
            description={`${student.category}${eventName}`}
            back={{ href: "/students", label: "Back" }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <form action={checkInBound}>
          <Button type="submit" className="min-h-11">Check In Today</Button>
        </form>
        <form action={togglePaidBound}>
          <Button type="submit" variant="outline" className="min-h-11">
            {paid ? "Mark Unpaid" : "Mark Paid"}
          </Button>
        </form>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={`/students/${id}/badge`}>
            <Tag aria-hidden /> Print Badge
          </Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={`/students/${id}/edit`}>Edit</Link>
        </Button>
        <Badge variant={paid ? "success" : "danger"}>{paid ? "Paid" : "Not Paid"}</Badge>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* What a volunteer needs in a hurry comes first. */}
          <MedicalInformation allergies={student.allergies} medicalNotes={student.medicalNotes} />
          <EmergencyContacts studentId={id} contacts={emergencyContactsOf(student)} />
          <Parents studentId={id} parents={parentsOf(student)} />
          <Details
            rows={[
              ["Full Name", student.name],
              ["Category", student.category],
              ["Shirt Size", student.size],
              ["Grade", student.grade],
              [
                "Date of Birth",
                student.dateOfBirth &&
                  `${new Date(student.dateOfBirth).toLocaleDateString("en-US", { timeZone: "UTC" })} (Age: ${age})`,
              ],
              ["Photo Consent", student.photoConsent ? "Yes" : "No"],
              ["Registered", new Date(student.createdAt).toLocaleDateString()],
            ]}
          />
          <Teachers studentId={id} assignments={student.teachers} />
          {student.notes && (
            <Section title="Notes">
              <p className="whitespace-pre-wrap wrap-anywhere text-sm text-foreground">{student.notes}</p>
            </Section>
          )}
          <Section title="Event Enrollment" manageHref={`/students/${id}/events`}>
            {student.events.length === 0 && (
              <p className="text-sm text-muted">Not enrolled in any events yet.</p>
            )}
            <ul className="space-y-3">
              {student.events.map(({ event, enrolledAt }) => {
                const daysAttended = allAttendance.filter((a) => a.eventId === event.id).length;
                return (
                  <li key={event.id} className="border-l-4 border-primary pl-4">
                    <div className="font-medium text-foreground">
                      {event.year}
                      {event.theme && ` – ${event.theme}`}
                      {event.isActive && <Badge variant="success" className="ml-2">Active</Badge>}
                    </div>
                    <p className="text-sm text-muted">
                      Enrolled {new Date(enrolledAt).toLocaleDateString()} • {daysAttended} day
                      {daysAttended !== 1 ? "s" : ""} attended
                    </p>
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>

        <div className="space-y-6">
          <AttendanceSummary records={attendanceRecords} />
          <Schedule sessions={schedule} />
          <PaymentStatus paidAt={payment?.paidAt ?? null} />
        </div>
      </div>
    </div>
  );
}
