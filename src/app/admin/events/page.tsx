import Link from "next/link";
import { Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { setActiveEvent } from "./actions";

export default async function EventsPage() {
  await requireRole("ADMIN");
  const events = await prisma.event.findMany({
    orderBy: { year: "desc" },
    include: { _count: { select: { studentEvents: true } } },
  });

  return (
    <div className="space-y-6">
      <PageHeader level="h2" title="Events" description="Only one event can be active at a time.">
        <Button asChild className="min-h-11">
          <Link href="/admin/events/new">Create Event</Link>
        </Button>
      </PageHeader>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Year</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden sm:table-cell">Students</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map((event) => (
              <TableRow key={event.id}>
                <TableCell className="wrap-anywhere">
                  <span className="font-medium text-foreground">{event.year}</span>
                  {event.theme && <span className="block text-muted">{event.theme}</span>}
                </TableCell>
                <TableCell>
                  <Badge variant={event.isActive ? "success" : "secondary"}>
                    {event.isActive ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell className="hidden sm:table-cell">{event._count.studentEvents}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {!event.isActive && (
                      <form action={setActiveEvent.bind(null, event.id)}>
                        <Button type="submit" variant="outline" className="min-h-11">
                          Set Active<span className="sr-only"> {event.year}</span>
                        </Button>
                      </form>
                    )}
                    <Button asChild variant="outline" className="min-h-11">
                      <Link href={`/admin/events/${event.id}`}>
                        Edit<span className="sr-only"> {event.year}</span>
                      </Link>
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {events.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted">
                  No events yet. Create your first event to get started.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
