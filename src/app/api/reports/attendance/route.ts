import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { errorResponse } from "@/lib/error-response";
import { prisma } from "@/lib/prisma";
import { getDayRange, isValidDate } from "@/lib/date-utils";

export async function GET(request: NextRequest) {
  try {
    await requireRole("STAFF");

    const searchParams = request.nextUrl.searchParams;
    const eventId = Number(searchParams.get("eventId"));
    const dateStr = searchParams.get("date");
    const categoryFilter = searchParams.get("category");

    if (!eventId || Number.isNaN(eventId)) {
      return NextResponse.json({ error: "Event ID is required" }, { status: 400 });
    }

    if (!dateStr) {
      return NextResponse.json({ error: "Date is required" }, { status: 400 });
    }

    const { start, end } = getDayRange(dateStr);
    if (!isValidDate(start)) {
      return NextResponse.json({ error: "Date is not a real day" }, { status: 400 });
    }

    // Get all students for the event
    const students = await prisma.student.findMany({
      where: {
        events: { some: { eventId } },
        ...(categoryFilter ? { category: categoryFilter } : {}),
      },
      select: {
        id: true,
        name: true,
        category: true,
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });

    // Get attendance records for the selected date
    const attendanceRecords = await prisma.attendance.findMany({
      where: {
        eventId,
        date: { gte: start, lt: end },
      },
      select: {
        studentId: true,
        date: true,
      },
    });

    // Create a map of student ID to check-in time
    const attendanceMap = new Map(
      attendanceRecords.map((r) => [r.studentId, r.date.toISOString()])
    );

    // Combine student data with attendance
    const studentsWithAttendance = students.map((student) => ({
      id: student.id,
      name: student.name,
      category: student.category,
      checkedIn: attendanceMap.has(student.id),
      checkInTime: attendanceMap.get(student.id),
    }));

    // Calculate summary
    const total = studentsWithAttendance.length;
    const checkedIn = studentsWithAttendance.filter((s) => s.checkedIn).length;
    const notCheckedIn = total - checkedIn;
    const percentage = total > 0 ? Math.round((checkedIn / total) * 100) : 0;

    return NextResponse.json({
      students: studentsWithAttendance,
      summary: {
        total,
        checkedIn,
        notCheckedIn,
        percentage,
      },
      date: dateStr,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Attendance report error:", error);
    return errorResponse(error, "Failed to generate attendance report");
  }
}

