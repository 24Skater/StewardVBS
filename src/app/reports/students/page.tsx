import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import { getActiveEvent } from "@/lib/event";
import { prisma } from "@/lib/prisma";
import StudentReportBuilder from "./StudentReportBuilder";

export default async function StudentReportPage() {
  await requireRole("STAFF");

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Student List Report" error={error} />;
  }

  const [categories, teachers] = await Promise.all([
    getCategories(event.id),
    prisma.teacher.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student List Report"
        description={[event.year, event.theme].filter(Boolean).join(" • ")}
        back={{ href: "/reports", label: "Reports" }}
      />
      <StudentReportBuilder
        eventId={event.id}
        eventYear={event.year}
        categories={[...new Set(categories.map(({ name }) => name))]}
        teachers={teachers}
      />
    </div>
  );
}
