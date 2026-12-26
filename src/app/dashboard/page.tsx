import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@steward-apps/ui";
import Bars from "@/components/Bars";
import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import Stat from "@/components/Stat";
import { getSession, requireAuth } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import { ageOn, getTodayRange } from "@/lib/date-utils";
import { getActiveEvent } from "@/lib/event";
import { prisma } from "@/lib/prisma";

const NEWEST = 5;
const TOP_TEACHERS = 5;
const AGE_GROUPS = [
  { name: "4 and under", upTo: 4 },
  { name: "5-6", upTo: 6 },
  { name: "7-8", upTo: 8 },
  { name: "9-10", upTo: 10 },
  { name: "11-12", upTo: 12 },
  { name: "13 and over", upTo: Infinity },
];

function byAge(birthdays: (Date | null)[]) {
  const today = new Date();
  const names = birthdays.map((birthday) =>
    birthday ? AGE_GROUPS.find(({ upTo }) => ageOn(today, birthday) <= upTo)?.name : "Unknown"
  );
  return [...AGE_GROUPS.map(({ name }) => name), "Unknown"]
    .map((name) => ({ name, count: names.filter((other) => other === name).length }))
    .filter(({ count }) => count > 0);
}

async function readDashboard(eventId: number) {
  const { start, end } = getTodayRange();
  const enrolled = { events: { some: { eventId } } };
  return Promise.all([
    prisma.student.findMany({
      where: enrolled,
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, category: true, dateOfBirth: true, createdAt: true },
    }),
    getCategories(eventId),
    prisma.teacher.findMany({
      where: { isActive: true },
      select: { name: true, _count: { select: { students: { where: { student: enrolled } } } } },
    }),
    prisma.student.count({ where: { ...enrolled, payments: { some: { eventId } } } }),
    prisma.attendance.count({ where: { eventId, date: { gte: start, lt: end } } }),
    prisma.attendance.count({ where: { eventId } }),
  ]);
}

export default async function Dashboard() {
  // Somebody who does not belong to this church has a cookie but no user here.
  if (!(await getSession())?.user) redirect("/auth/signin");
  const { user } = await requireAuth();
  // Children are named only to roles that may open their pages.
  const seesStudents = user.role !== "VIEWER";
  const isAdmin = user.role === "ADMIN";

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Dashboard" error={error} />;
  }

  const [students, categories, teachers, paid, today, total] = await readDashboard(event.id);
  const unpaid = students.length - paid;
  const percentPaid = students.length ? Math.round((paid / students.length) * 100) : 0;
  const busiest = teachers
    .map(({ name, _count }) => ({ name, count: _count.students }))
    .sort((a, b) => b.count - a.count)
    .slice(0, TOP_TEACHERS);

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description={[event.year, event.theme].filter(Boolean).join(" • ")}>
        {seesStudents && (
          <>
            <Button asChild className="min-h-11">
              <Link href="/checkin">Check-In</Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/students/new">Add Student</Link>
            </Button>
          </>
        )}
      </PageHeader>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Checked In Today"
          value={today}
          hint={`${total} across the event`}
          href={seesStudents ? "/attendance" : undefined}
        />
        <Stat label="Students Enrolled" value={students.length} href={seesStudents ? "/students" : undefined} />
        <Stat label="Paid" value={paid} hint={`${percentPaid}% of students`} />
        <Stat label="Not Paid" value={unpaid} href={seesStudents ? "/reports/enrollment" : undefined} />
      </dl>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Section title="Students by Category">
          <Bars
            bars={categories.map(({ name, color }) => ({
              name,
              color,
              count: students.filter(({ category }) => category === name).length,
            }))}
            empty="No categories yet"
          />
        </Section>
        <Section title="Students by Age">
          <Bars bars={byAge(students.map(({ dateOfBirth }) => dateOfBirth))} empty="No students enrolled yet" />
        </Section>
        <Section title="Students by Teacher" manageHref={isAdmin ? "/admin/teachers" : undefined}>
          <Bars bars={busiest} empty="No teachers added yet" />
        </Section>
        {seesStudents && (
          <Section title="Newest Students">
            {students.length === 0 && <p className="text-sm text-muted">No students enrolled yet.</p>}
            <ul>
              {students.slice(0, NEWEST).map(({ id, name, category, createdAt }) => (
                <li key={id} className="flex min-h-11 items-center justify-between gap-3 text-sm">
                  <Link
                    href={`/students/${id}`}
                    className="flex min-h-11 items-center font-medium text-link wrap-anywhere hover:underline"
                  >
                    {name}
                  </Link>
                  <span className="shrink-0 text-right text-muted">
                    {category}
                    <span className="block">{createdAt.toLocaleDateString()}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}
