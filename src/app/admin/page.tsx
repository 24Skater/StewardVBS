import Link from "next/link";
import { Button } from "@steward-apps/ui";
import PageHeader from "@/components/PageHeader";
import Stat from "@/components/Stat";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function AdminDashboard() {
  await requireRole("ADMIN");
  const [events, users, teachers, categories, activeEvent] = await Promise.all([
    prisma.event.count(),
    // Memberships, not users: a login is global, so counting users counts every church's.
    prisma.membership.count(),
    prisma.teacher.count({ where: { isActive: true } }),
    prisma.studentCategory.count(),
    prisma.event.findFirst({ where: { isActive: true }, orderBy: { year: "desc" } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        level="h2"
        title={activeEvent ? `Active event: ${activeEvent.year}` : "No active event"}
        description={activeEvent ? (activeEvent.theme ?? undefined) : "Check-in and reports need one. Set it under Events."}
      >
        <Button asChild className="min-h-11">
          <Link href={activeEvent ? `/admin/events/${activeEvent.id}` : "/admin/events"}>
            {activeEvent ? "Edit Event" : "Choose an Event"}
          </Link>
        </Button>
      </PageHeader>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Events" value={events} href="/admin/events" />
        <Stat label="Users" value={users} href="/admin/users" />
        <Stat label="Active Teachers" value={teachers} href="/admin/teachers" />
        <Stat label="Categories" value={categories} href="/admin/categories" />
      </dl>

      <div className="flex flex-wrap gap-3">
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/admin/users/invite">Invite User</Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/admin/events/new">Create New Event</Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/admin/settings">Update Settings</Link>
        </Button>
      </div>
    </div>
  );
}
