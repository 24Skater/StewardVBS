import { Alert, AlertDescription } from "@steward-apps/ui";
import PageHeader from "./PageHeader";

export default function NoActiveEvent({ title, error }: { title: string; error: unknown }) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} />
      <Alert variant="danger">
        <AlertDescription>
          {error instanceof Error
            ? error.message
            : "No active event found. Please activate an event in the admin panel."}
        </AlertDescription>
      </Alert>
    </div>
  );
}
