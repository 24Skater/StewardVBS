import type { ScheduleSession } from "@prisma/client";
import { Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";
import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import ReportActions from "@/components/ReportActions";
import { requireRole } from "@/lib/auth";
import { dayKey, timeRange } from "@/lib/date-utils";
import { getActiveEvent } from "@/lib/event";
import { prisma } from "@/lib/prisma";

const DAY: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric", year: "numeric" };
const BACK = { href: "/reports", label: "Reports" };

export default async function ScheduleReportPage() {
  await requireRole("STAFF");

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Schedule Report" error={error} />;
  }

  const sessions = await prisma.scheduleSession.findMany({
    where: { eventId: event.id },
    orderBy: { start: "asc" },
  });
  const days = [...new Set(sessions.map(({ start }) => dayKey(start)))];
  const rows = [
    ["Date", "Time", "Title", "Location", "Group"],
    ...sessions.map((session) => [
      dayKey(session.start),
      timeRange(session),
      session.title,
      session.location,
      session.group || "All",
    ]),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Schedule Report" description={[event.year, event.theme].filter(Boolean).join(" • ")} back={BACK}>
        {sessions.length > 0 && <ReportActions fileName={`schedule_${event.year}.csv`} rows={rows} />}
      </PageHeader>

      {sessions.length === 0 && <p className="text-muted">No sessions yet. Add them on the Schedule page.</p>}
      {days.map((day) => (
        <Day key={day} sessions={sessions.filter(({ start }) => dayKey(start) === day)} />
      ))}
    </div>
  );
}

function Day({ sessions }: { sessions: ScheduleSession[] }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-foreground">{sessions[0].start.toLocaleDateString("en-US", DAY)}</h2>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>Session</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Group</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.map((session) => (
              <TableRow key={session.id}>
                <TableCell className="whitespace-nowrap">{timeRange(session)}</TableCell>
                <TableCell className="font-medium text-foreground wrap-anywhere">{session.title}</TableCell>
                <TableCell className="wrap-anywhere">{session.location}</TableCell>
                <TableCell className="wrap-anywhere">{session.group || "All"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </section>
  );
}
