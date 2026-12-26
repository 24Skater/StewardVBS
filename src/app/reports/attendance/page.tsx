import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import { dayKey } from "@/lib/date-utils";
import { getActiveEvent } from "@/lib/event";
import { prisma } from "@/lib/prisma";
import AttendanceReportBuilder from "./AttendanceReportBuilder";

export default async function AttendanceReportPage() {
  await requireRole("STAFF");

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Attendance Report" error={error} />;
  }

  const [categories, checkIns] = await Promise.all([
    getCategories(event.id),
    prisma.attendance.findMany({
      where: { eventId: event.id },
      select: { date: true },
      orderBy: { date: "desc" },
    }),
  ]);
  const days = [...new Set(checkIns.map(({ date }) => dayKey(date)))];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance Report"
        description={[event.year, event.theme].filter(Boolean).join(" • ")}
        back={{ href: "/reports", label: "Reports" }}
      />
      <AttendanceReportBuilder
        eventId={event.id}
        eventYear={event.year}
        categories={[...new Set(categories.map(({ name }) => name))]}
        days={days}
        today={dayKey(new Date())}
      />
    </div>
  );
}
