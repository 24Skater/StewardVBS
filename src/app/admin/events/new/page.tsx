import { Card } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import EventFields from "../EventFields";
import { createEvent } from "../actions";

export default async function NewEventPage() {
  await requireRole("ADMIN");

  return (
    <div className="space-y-6">
      <PageHeader level="h2" title="Create New Event" description="Create a VBS event for a year." />
      <Card className="p-4 sm:p-6">
        <ActionForm action={createEvent} submitLabel="Create Event" doneHref="/admin/events">
          <EventFields />
        </ActionForm>
      </Card>
    </div>
  );
}
