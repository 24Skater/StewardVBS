import { prisma } from "@/lib/prisma";
import { getActiveEvent } from "@/lib/event";
import { requireRole } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import { getDayRange } from "@/lib/date-utils";
import NameLink from "@/components/NameLink";
import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import RosterFilters from "@/components/RosterFilters";
import { undoAttendance } from "./actions";
import { Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";

/** Less padding on phones, so Undo stays on the screen. */
const CELL = "px-2 sm:px-4";

type PageProps = {
  searchParams: Promise<{
    date?: string; // yyyy-mm-dd
    q?: string;
    category?: string;
  }>;
};

export default async function AttendancePage({ searchParams }: PageProps) {
  await requireRole("STAFF");

  const resolvedSearchParams = await searchParams;
  const { date, q } = resolvedSearchParams;
  const category = (resolvedSearchParams.category ?? "").trim() || undefined;

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Attendance" error={error} />;
  }

  const { start, end } = getDayRange(date);
  const categories = await getCategories(event.id);

  // Pull today's attendance (filtered)
  const records = await prisma.attendance.findMany({
    where: {
      eventId: event.id,
      date: { gte: start, lt: end },
      student: {
        ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
        ...(category ? { category } : {}),
      },
    },
    include: {
      student: { select: { id: true, name: true, category: true, size: true } },
    },
    orderBy: { date: "desc" },
  });

  // quick counts
  const total = records.length;
  const byCat = records.reduce<Record<string, number>>((acc, r) => {
    const key = r.student.category;
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  // Keep current filters for Export CSV link
  const qs = new URLSearchParams();
  if (date) qs.set("date", date);
  if (q) qs.set("q", q);
  if (category) qs.set("category", category);
  const exportHref = `/attendance/export?${qs.toString()}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance">
        <Button asChild variant="outline" className="min-h-11">
          <a href={exportHref} download>
            Export CSV
          </a>
        </Button>
      </PageHeader>

      <RosterFilters path="/attendance" categories={categories} withDate />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Count label="Present" value={total} />
        {categories.map((cat) => (
          <Count key={cat.name} label={cat.name} value={byCat[cat.name] ?? 0} />
        ))}
      </dl>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className={CELL}>Name</TableHead>
              <TableHead className="hidden sm:table-cell">Category</TableHead>
              <TableHead className="hidden sm:table-cell">Size</TableHead>
              <TableHead className={CELL}>Time</TableHead>
              <TableHead className={`${CELL} text-right`}>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((r) => (
              <TableRow key={r.id}>
                <TableCell className={`${CELL} py-1`}>
                  <NameLink student={r.student} />
                </TableCell>
                <TableCell className="hidden sm:table-cell">{r.student.category}</TableCell>
                <TableCell className="hidden sm:table-cell">{r.student.size}</TableCell>
                <TableCell className={`${CELL} whitespace-nowrap`}>
                  {new Date(r.date).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </TableCell>
                <TableCell className={`${CELL} py-1 text-right`}>
                  <form action={undoAttendance}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="date" value={date ?? ""} />
                    <Button type="submit" variant="outline" className="min-h-11 text-danger">
                      Undo<span className="sr-only"> check-in for {r.student.name}</span>
                    </Button>
                  </form>
                </TableCell>
              </TableRow>
            ))}

            {records.length === 0 && (
              <TableRow>
                <TableCell className="py-6 text-muted" colSpan={5}>
                  No attendance records with current filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <dt className="text-sm text-muted wrap-anywhere">{label}</dt>
      <dd className="text-2xl font-semibold text-foreground">{value}</dd>
    </Card>
  );
}
