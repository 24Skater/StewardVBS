import Link from "next/link";
import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";
import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import ReportActions from "@/components/ReportActions";
import Stat from "@/components/Stat";
import { requireRole } from "@/lib/auth";
import { getActiveEvent } from "@/lib/event";
import { prisma } from "@/lib/prisma";

const BACK = { href: "/reports", label: "Reports" };
const yesNo = (value: boolean) => (value ? "Yes" : "No");

async function readStudents(eventId: number) {
  const students = await prisma.student.findMany({
    where: { events: { some: { eventId } } },
    select: {
      id: true,
      name: true,
      category: true,
      createdAt: true,
      parentName: true,
      emergencyContact: true,
      _count: { select: { payments: { where: { eventId } }, parents: true, emergencyContacts: true } },
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  return students.map(({ id, name, category, createdAt, parentName, emergencyContact, _count }) => {
    const hasPaid = _count.payments > 0;
    const hasParent = _count.parents > 0 || Boolean(parentName);
    const hasEmergency = _count.emergencyContacts > 0 || Boolean(emergencyContact);
    const missing = [
      ...(hasPaid ? [] : ["Payment"]),
      ...(hasParent ? [] : ["Parent"]),
      ...(hasEmergency ? [] : ["Emergency contact"]),
    ];
    return { id, name, category, createdAt, hasPaid, hasParent, hasEmergency, missing };
  });
}

export default async function EnrollmentReportPage() {
  await requireRole("STAFF");

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Enrollment Report" error={error} />;
  }

  const students = await readStudents(event.id);
  const count = (matches: (student: (typeof students)[number]) => boolean) => students.filter(matches).length;
  const rows = [
    ["Name", "Category", "Paid", "Parent Info", "Emergency Contact", "Status", "Registered"],
    ...students.map((student) => [
      student.name,
      student.category,
      yesNo(student.hasPaid),
      yesNo(student.hasParent),
      yesNo(student.hasEmergency),
      student.missing.length ? "Incomplete" : "Complete",
      student.createdAt.toLocaleDateString(),
    ]),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enrollment Report"
        description={[event.year, event.theme].filter(Boolean).join(" • ")}
        back={BACK}
      >
        <ReportActions fileName={`enrollment_${event.year}.csv`} rows={rows} />
      </PageHeader>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
        <Stat label="Enrolled" value={students.length} />
        <Stat label="Not Paid" value={count(({ hasPaid }) => !hasPaid)} />
        <Stat label="No Parent Listed" value={count(({ hasParent }) => !hasParent)} />
        <Stat label="No Emergency Contact" value={count(({ hasEmergency }) => !hasEmergency)} />
      </dl>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden sm:table-cell print:table-cell">Category</TableHead>
              <TableHead>Missing</TableHead>
              <TableHead className="hidden sm:table-cell print:table-cell">Registered</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map(({ id, name, category, createdAt, missing }) => (
              <TableRow key={id}>
                <TableCell className="py-1">
                  <Link
                    href={`/students/${id}`}
                    className="flex min-h-11 items-center font-medium text-link wrap-anywhere hover:underline print:min-h-0"
                  >
                    {name}
                  </Link>
                </TableCell>
                <TableCell className="hidden sm:table-cell print:table-cell">{category}</TableCell>
                <TableCell>
                  <span className="flex flex-wrap gap-1">
                    {missing.map((item) => (
                      <Badge key={item} variant="warning">
                        {item}
                      </Badge>
                    ))}
                    {missing.length === 0 && <Badge variant="success">Complete</Badge>}
                  </span>
                </TableCell>
                <TableCell className="hidden whitespace-nowrap sm:table-cell print:table-cell">
                  {createdAt.toLocaleDateString()}
                </TableCell>
              </TableRow>
            ))}
            {students.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted">
                  No students enrolled yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
