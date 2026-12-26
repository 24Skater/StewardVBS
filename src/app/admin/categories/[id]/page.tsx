import { notFound } from "next/navigation";
import { Card } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import { getCategoryById } from "@/lib/categories";
import { prisma } from "@/lib/prisma";
import CategoryFields from "../CategoryFields";
import { saveCategory } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditCategoryPage({ params }: Props) {
  await requireRole("ADMIN");
  const id = Number((await params).id);
  if (isNaN(id)) return notFound();

  const category = await getCategoryById(id);
  if (!category) return notFound();

  const events = await prisma.event.findMany({
    select: { id: true, year: true, theme: true },
    orderBy: { year: "desc" },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        level="h2"
        title="Edit Category"
        description="Students already in it keep the old name if you rename it."
      />
      <Card className="p-4 sm:p-6">
        <ActionForm action={saveCategory.bind(null, id)} submitLabel="Save Changes" doneHref="/admin/categories">
          <CategoryFields category={category} events={events} />
        </ActionForm>
      </Card>
    </div>
  );
}
