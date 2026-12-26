import { Card } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import TeacherFields from "../TeacherFields";
import { createTeacher } from "../actions";

export default async function NewTeacherPage() {
  await requireRole("ADMIN");

  return (
    <div className="space-y-6">
      <PageHeader
        level="h2"
        title="Add Teacher"
        description="A teacher or volunteer. You can add a photo afterwards, from Edit."
      />
      <Card className="p-4 sm:p-6">
        <ActionForm action={createTeacher} submitLabel="Add Teacher" doneHref="/admin/teachers">
          <TeacherFields />
        </ActionForm>
      </Card>
    </div>
  );
}
