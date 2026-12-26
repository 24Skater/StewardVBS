import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Card } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import DeleteButton from "@/components/DeleteButton";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import Stat from "@/components/Stat";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import EventFields from "../EventFields";
import { deleteEvent, updateEvent } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditEventPage({ params }: Props) {
  await requireRole("ADMIN");
  const id = Number((await params).id);
  if (isNaN(id)) return notFound();

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      _count: { select: { studentEvents: true, attendances: true, payments: true, sessions: true } },
    },
  });
  if (!event) return notFound();

  const { studentEvents, attendances, payments, sessions } = event._count;

  return (
    <div className="space-y-6">
      <PageHeader level="h2" title={`Edit ${event.year} Event`} />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Students" value={studentEvents} />
        <Stat label="Attendance Records" value={attendances} />
        <Stat label="Payments" value={payments} />
        <Stat label="Sessions" value={sessions} />
      </dl>

      <Card className="p-4 sm:p-6">
        <ActionForm action={updateEvent.bind(null, id)} submitLabel="Save Changes" doneHref="/admin/events">
          <EventFields event={event} />
        </ActionForm>
      </Card>

      <Section title="Delete This Event" icon={AlertTriangle} tone="danger">
        <p className="mb-4 text-sm text-foreground">
          This deletes the event&apos;s enrollments, attendance, payments, schedule and its own categories. It cannot be
          undone. The students themselves are kept, but are no longer enrolled in it.
        </p>
        <DeleteButton
          action={deleteEvent.bind(null, id)}
          confirmMessage={`Delete the ${event.year} event, with ${studentEvents} enrollments, ${attendances} attendance records and ${payments} payments? This cannot be undone.`}
        >
          Delete Event
        </DeleteButton>
      </Section>
    </div>
  );
}
