import { prisma } from "@/lib/prisma";
import { getActiveEvent } from "@/lib/event";
import { requireRole } from "@/lib/auth";
import { getCategories } from "@/lib/categories";
import { getTodayRange } from "@/lib/date-utils";
import NoActiveEvent from "@/components/NoActiveEvent";
import PageHeader from "@/components/PageHeader";
import RosterFilters from "@/components/RosterFilters";
import { checkInById } from "./actions";
import type { Student } from "@prisma/client";
import { Check } from "lucide-react";
import { Alert, AlertDescription, Badge, Button } from "@steward-apps/ui";

type PageProps = {
  searchParams: Promise<{
    q?: string;
    category?: string;
  }>;
};

export default async function CheckInPage({ searchParams }: PageProps) {
  const resolvedSearchParams = await searchParams;
  const q = (resolvedSearchParams.q ?? "").trim();
  const category = (resolvedSearchParams.category ?? "").trim() || undefined;

  await requireRole("STAFF");

  let event;
  try {
    event = await getActiveEvent();
  } catch (error) {
    return <NoActiveEvent title="Check-In" error={error} />;
  }

  const { start, end } = getTodayRange();
  const categories = await getCategories(event.id);

  // Require at least a 2-char search query or a category filter before hitting the DB —
  // prevents loading the entire roster on every page load.
  const hasFilter = q.length >= 2 || !!category;

  const students = hasFilter
    ? await prisma.student.findMany({
        where: {
          events: { some: { eventId: event.id } },
          ...(q.length >= 2
            ? { name: { contains: q, mode: "insensitive" } }
            : {}),
          ...(category ? { category } : {}),
        },
        orderBy: { name: "asc" },
        include: {
          attendances: {
            where: { eventId: event.id, date: { gte: start, lt: end } },
            select: { id: true },
          },
        },
      })
    : [];

  // Bind actions for each student (required for <form action={...}>)
  const bound = (id: number) => checkInById.bind(null, id);

  return (
    <div className="space-y-6">
      <PageHeader title="Check-In" />

      <RosterFilters path="/checkin" categories={categories} autoFocus />

      {!hasFilter && (
        <Alert role="status" variant="info">
          <AlertDescription>
            Search by name (2+ characters) or select a category to load students.
          </AlertDescription>
        </Alert>
      )}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {students.map((s) => (
          <StudentCard
            key={s.id}
            student={s}
            present={s.attendances.length > 0}
            action={bound(s.id)}
          />
        ))}
      </ul>

      {hasFilter && students.length === 0 && (
        <p className="text-muted">No students match your search.</p>
      )}
    </div>
  );
}

type CardProps = {
  student: Pick<Student, "name" | "category" | "size" | "allergies" | "medicalNotes">;
  present: boolean;
  action: () => Promise<void>;
};

function StudentCard({ student, present, action }: CardProps) {
  const alerts = [student.allergies, student.medicalNotes].filter(Boolean);

  return (
    <li
      className={`flex flex-col gap-3 rounded-lg border p-4 ${
        present ? "border-success/40 bg-success/10" : "border-border bg-surface"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="wrap-anywhere text-lg font-semibold text-foreground">{student.name}</p>
          <p className="text-sm text-muted">
            {student.category} • {student.size}
          </p>
        </div>
        {present ? (
          <Badge variant="success" className="gap-1 text-sm">
            <Check className="size-4" aria-hidden /> Present
          </Badge>
        ) : (
          <form action={action} className="shrink-0">
            <Button type="submit" size="lg">
              Check In<span className="sr-only"> {student.name}</span>
            </Button>
          </form>
        )}
      </div>

      {/* Volunteers act on this, so it is never shortened or hidden behind a hover. */}
      {alerts.length > 0 && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
          <p className="font-semibold">⚠ Alert</p>
          {alerts.map((text, index) => (
            <p key={index} className="whitespace-pre-wrap wrap-anywhere">
              {text}
            </p>
          ))}
        </div>
      )}
    </li>
  );
}
