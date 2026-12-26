import { Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import CategorySelect from "@/components/CategorySelect";
import ConfirmButton from "@/components/ConfirmButton";
import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { TextField, TextareaField } from "@/components/form-fields";
import { requireRole } from "@/lib/auth";
import { MAX_LOCATION_LENGTH, MAX_NOTES_LENGTH, MAX_TITLE_LENGTH } from "@/lib/constants";
import { timeRange } from "@/lib/date-utils";
import { getActiveEvent } from "@/lib/event";
import { prisma } from "@/lib/prisma";
import { createSession, deleteSession } from "./actions";

export default async function SchedulePage() {
  await requireRole("STAFF");

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Schedule" error={error} />;
  }

  const sessions = await prisma.scheduleSession.findMany({
    where: { eventId: event.id },
    orderBy: { start: "asc" },
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Schedule" description={[event.year, event.theme].filter(Boolean).join(" • ")} />

      <Section title="Add Session">
        <ActionForm action={createSession} submitLabel="Add Session" clears>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField name="title" label="Title" required maxLength={MAX_TITLE_LENGTH} />
            <TextField name="start" label="Starts" type="datetime-local" required />
            <TextField name="end" label="Ends" type="datetime-local" required />
            <TextField name="location" label="Location" maxLength={MAX_LOCATION_LENGTH} />
            <CategorySelect eventId={event.id} />
            <TextareaField
              name="notes"
              label="Notes"
              rows={2}
              maxLength={MAX_NOTES_LENGTH}
              className="sm:col-span-2 lg:col-span-3"
            />
          </div>
        </ActionForm>
      </Section>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Session</TableHead>
              <TableHead>Time</TableHead>
              <TableHead className="hidden sm:table-cell">Location</TableHead>
              <TableHead className="hidden sm:table-cell">Group</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.map((session) => (
              <TableRow key={session.id}>
                <TableCell className="wrap-anywhere">
                  <span className="font-medium text-foreground">{session.title}</span>
                  {session.notes && <span className="block text-muted">{session.notes}</span>}
                  <span className="block text-muted sm:hidden">
                    {[session.location, session.group || "All groups"].filter(Boolean).join(" • ")}
                  </span>
                </TableCell>
                <TableCell>
                  {session.start.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                  <span className="block text-muted">{timeRange(session)}</span>
                </TableCell>
                <TableCell className="hidden wrap-anywhere sm:table-cell">{session.location}</TableCell>
                <TableCell className="hidden wrap-anywhere sm:table-cell">{session.group || "All"}</TableCell>
                <TableCell className="text-right">
                  <ConfirmButton
                    action={deleteSession.bind(null, session.id)}
                    confirmMessage={`Delete ${session.title}? This cannot be undone.`}
                  >
                    Delete<span className="sr-only"> {session.title}</span>
                  </ConfirmButton>
                </TableCell>
              </TableRow>
            ))}
            {sessions.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-muted">
                  No sessions yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
