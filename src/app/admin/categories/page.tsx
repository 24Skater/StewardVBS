import Link from "next/link";
import { Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";
import ConfirmButton from "@/components/ConfirmButton";
import PageHeader from "@/components/PageHeader";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { removeCategory } from "./actions";

export default async function CategoriesPage() {
  await requireRole("ADMIN");
  const categories = await prisma.studentCategory.findMany({
    include: { event: { select: { year: true, theme: true } } },
    orderBy: [{ order: "asc" }, { name: "asc" }],
  });
  // The ones for every event first, then the newest event's.
  const sorted = [...categories].sort((a, b) => (b.event?.year ?? Infinity) - (a.event?.year ?? Infinity) || 0);

  return (
    <div className="space-y-6">
      <PageHeader level="h2" title="Student Categories" description="The groups children are placed in.">
        <Button asChild className="min-h-11">
          <Link href="/admin/categories/new">Add Category</Link>
        </Button>
      </PageHeader>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden sm:table-cell">Event</TableHead>
              <TableHead className="hidden sm:table-cell">Order</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((category) => (
              <TableRow key={category.id}>
                <TableCell className="wrap-anywhere">
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    {category.color && (
                      <span
                        aria-hidden
                        className="size-4 shrink-0 rounded border border-border"
                        style={{ backgroundColor: category.color }}
                      />
                    )}
                    {category.name}
                  </span>
                  {category.description && <span className="block text-muted">{category.description}</span>}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {category.event ? [category.event.year, category.event.theme].filter(Boolean).join(" • ") : "All events"}
                </TableCell>
                <TableCell className="hidden sm:table-cell">{category.order}</TableCell>
                <TableCell className="text-right">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button asChild variant="outline" className="min-h-11">
                      <Link href={`/admin/categories/${category.id}`}>
                        Edit<span className="sr-only"> {category.name}</span>
                      </Link>
                    </Button>
                    <ConfirmButton
                      action={removeCategory.bind(null, category.id)}
                      confirmMessage={`Delete category "${category.name}"? Students in it keep the name, but nobody else can be put in it.`}
                    >
                      Delete<span className="sr-only"> {category.name}</span>
                    </ConfirmButton>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {sorted.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-muted">
                  No categories yet. Create one to get started.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
