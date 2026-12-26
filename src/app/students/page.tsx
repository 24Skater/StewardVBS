import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import NameLink from "@/components/NameLink";
import PageHeader from "@/components/PageHeader";
import RosterFilters from "@/components/RosterFilters";
import { parsePagination, getSkip, calculatePagination } from "@/lib/pagination";
import { Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";

type Props = {
  searchParams: Promise<{
    q?: string;
    category?: string;
    size?: string;
    page?: string;
    pageSize?: string;
  }>;
};

export default async function StudentsPage({ searchParams }: Props) {
  await requireRole("STAFF");

  const resolvedSearchParams = await searchParams;
  const { q = "", category, size } = resolvedSearchParams;
  const { page, pageSize } = parsePagination(resolvedSearchParams);

  const where = {
    ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}),
    ...(category ? { category } : {}),
    ...(size ? { size } : {}),
  };

  const sizeRows = await prisma.student.findMany({
    select: { size: true },
    distinct: ["size"],
    orderBy: { size: "asc" },
  });
  const sizes = sizeRows.map((r) => r.size);
  const categories = await getCategories();

  const total = await prisma.student.count({ where });

  const students = await prisma.student.findMany({
    where,
    orderBy: { name: "asc" },
    skip: getSkip(page, pageSize),
    take: pageSize,
    include: {
      _count: { select: { events: true, attendances: true } },
    },
  });

  const pagination = calculatePagination(total, page, pageSize);

  const pageHref = (target: number) =>
    `/students?${new URLSearchParams({ ...resolvedSearchParams, page: String(target) })}`;
  const first = getSkip(page, pageSize) + 1;

  return (
    <div className="space-y-6">
      <PageHeader title="Students">
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/students/import">Import CSV</Link>
        </Button>
        <Button asChild className="min-h-11">
          <Link href="/students/new">Add Student</Link>
        </Button>
      </PageHeader>

      <RosterFilters path="/students" categories={categories} sizes={sizes} />

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden sm:table-cell">Size</TableHead>
              <TableHead className="hidden sm:table-cell">Category</TableHead>
              <TableHead className="text-right">Events</TableHead>
              <TableHead className="text-right">Check-ins</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="py-1">
                  <NameLink student={s} />
                </TableCell>
                <TableCell className="hidden sm:table-cell">{s.size}</TableCell>
                <TableCell className="hidden sm:table-cell">{s.category}</TableCell>
                <TableCell className="text-right text-muted">{s._count.events}</TableCell>
                <TableCell className="text-right text-muted">{s._count.attendances}</TableCell>
              </TableRow>
            ))}
            {students.length === 0 && (
              <TableRow>
                <TableCell className="py-6 text-muted" colSpan={5}>
                  No students found.{" "}
                  <Link href="/students/new" className="font-medium text-link hover:underline">
                    Add a student
                  </Link>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {pagination.totalPages > 1 && (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {students.length > 0
              ? `Showing ${first} to ${first + students.length - 1} of ${pagination.total}`
              : `Page ${page} of ${pagination.totalPages}`}
          </p>
          <div className="flex gap-2">
            {pagination.hasPrev && (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={pageHref(Math.min(page - 1, pagination.totalPages))}>Previous</Link>
              </Button>
            )}
            {pagination.hasNext && (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={pageHref(page + 1)}>Next</Link>
              </Button>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
