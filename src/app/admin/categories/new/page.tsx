import { Card } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import CategoryFields from "../CategoryFields";
import { addCategory } from "../actions";

export default async function NewCategoryPage() {
  await requireRole("ADMIN");
  const events = await prisma.event.findMany({
    select: { id: true, year: true, theme: true },
    orderBy: { year: "desc" },
  });

  return (
    <div className="space-y-6">
      <PageHeader level="h2" title="Create Category" />
      <Card className="p-4 sm:p-6">
        <ActionForm action={addCategory} submitLabel="Create Category" doneHref="/admin/categories">
          <CategoryFields events={events} />
        </ActionForm>
      </Card>
    </div>
  );
}
