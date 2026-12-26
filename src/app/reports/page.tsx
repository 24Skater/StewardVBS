import Link from "next/link";
import { CalendarDays, ClipboardCheck, ClipboardList, Users } from "lucide-react";
import { Card } from "@steward-apps/ui";
import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import { getActiveEvent } from "@/lib/event";
import { prisma } from "@/lib/prisma";

const count = (many: number, one: string) => `${many} ${one}${many === 1 ? "" : "s"}`;

export default async function ReportsPage() {
  await requireRole("STAFF");

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Reports" error={error} />;
  }

  const eventId = event.id;
  const [students, checkIns, sessions] = await Promise.all([
    prisma.studentEvent.count({ where: { eventId } }),
    prisma.attendance.count({ where: { eventId } }),
    prisma.scheduleSession.count({ where: { eventId } }),
  ]);

  const reports = [
    {
      title: "Student List",
      about: "Choose the details you need, such as allergies or parent phone numbers.",
      href: "/reports/students",
      icon: Users,
      size: count(students, "student"),
    },
    {
      title: "Attendance",
      about: "Who came on a day, and who did not.",
      href: "/reports/attendance",
      icon: ClipboardCheck,
      size: count(checkIns, "check-in"),
    },
    {
      title: "Enrollment",
      about: "Who has paid, and who is missing a parent or an emergency contact.",
      href: "/reports/enrollment",
      icon: ClipboardList,
      size: `${students} enrolled`,
    },
    {
      title: "Schedule",
      about: "Every session, day by day.",
      href: "/reports/schedule",
      icon: CalendarDays,
      size: count(sessions, "session"),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description={`Print or export for ${[event.year, event.theme].filter(Boolean).join(" • ")}`} />
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {reports.map(({ title, about, href, icon: Icon, size }) => (
          <li key={href}>
            <Card className="relative flex h-full gap-4 p-4 transition-shadow hover:shadow-md sm:p-6">
              <Icon className="size-6 shrink-0 text-muted" aria-hidden />
              <div>
                <h2 className="text-lg font-semibold text-foreground">
                  <Link href={href} className="after:absolute after:inset-0 hover:underline">
                    {title}
                  </Link>
                </h2>
                <p className="mt-1 text-sm text-foreground">{about}</p>
                <p className="mt-2 text-sm text-muted">{size}</p>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
