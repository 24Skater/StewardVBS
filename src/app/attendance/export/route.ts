import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveEvent } from "@/lib/event";
import { requireRole } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { dayKey, getDayRange, isValidDate } from "@/lib/date-utils";
import { errorResponse } from "@/lib/error-response";
import { ValidationError } from "@/lib/errors";

export async function GET(req: Request) {
  try {
    await requireRole("STAFF");

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q");
    const category = searchParams.get("category");
    const { start, end } = getDayRange(searchParams.get("date") ?? undefined);
    if (!isValidDate(start)) throw new ValidationError("Date is not a real day");

    const event = await getActiveEvent();
    const records = await prisma.attendance.findMany({
      where: {
        eventId: event.id,
        date: { gte: start, lt: end },
        student: {
          ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
          ...(category ? { category } : {}),
        },
      },
      include: { student: true },
      orderBy: { date: "asc" },
    });

    const csv = toCsv([
      ["Name", "Category", "Size", "Checked In At", "Student ID", "Attendance ID"],
      ...records.map(({ id, date, studentId, student }) => [
        student.name,
        student.category,
        student.size,
        date.toISOString(),
        studentId,
        id,
      ]),
    ]);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="attendance_${dayKey(start)}.csv"`,
      },
    });
  } catch (error) {
    console.error("Attendance export error:", error);
    return errorResponse(error, "Failed to export attendance");
  }
}
