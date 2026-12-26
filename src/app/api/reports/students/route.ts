import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { errorResponse } from "@/lib/error-response";
import { prisma } from "@/lib/prisma";
import { ageOn } from "@/lib/date-utils";

export async function GET(request: NextRequest) {
  try {
    await requireRole("STAFF");

    const searchParams = request.nextUrl.searchParams;
    const eventId = Number(searchParams.get("eventId"));
    const fields = searchParams.get("fields")?.split(",") || ["name", "category", "size"];
    const categoryFilter = searchParams.get("category");
    const teacherIdFilter = searchParams.get("teacherId");

    if (!eventId || Number.isNaN(eventId)) {
      return NextResponse.json({ error: "Event ID is required" }, { status: 400 });
    }

    const teacherId = teacherIdFilter ? Number(teacherIdFilter) : undefined;
    if (teacherId !== undefined && !(Number.isInteger(teacherId) && teacherId > 0)) {
      return NextResponse.json({ error: "Teacher is not valid" }, { status: 400 });
    }

    // Fetch students with related data
    const students = await prisma.student.findMany({
      where: {
        events: { some: { eventId } },
        ...(categoryFilter ? { category: categoryFilter } : {}),
        ...(teacherId ? { teachers: { some: { teacherId } } } : {}),
      },
      include: {
        payments: { where: { eventId }, take: 1 },
        attendances: { where: { eventId } },
        parents: { where: { isPrimary: true }, take: 1 },
        emergencyContacts: { orderBy: { priority: "asc" }, take: 1 },
        teachers: { include: { teacher: true } },
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });

    // Get teacher name for filter display
    let teacherName: string | undefined;
    if (teacherId) {
      const teacher = await prisma.teacher.findUnique({
        where: { id: teacherId },
        select: { name: true },
      });
      teacherName = teacher?.name;
    }

    // Transform data based on requested fields
    const transformedStudents = students.map((student) => {
      const result: Record<string, unknown> = {};

      // Calculate age if needed
      const age = student.dateOfBirth ? ageOn(new Date(), student.dateOfBirth) : null;

      const primaryParent = student.parents[0];
      const primaryEmergency = student.emergencyContacts[0];
      const hasPaid = student.payments.length > 0;

      for (const field of fields) {
        switch (field) {
          case "name":
            result.name = student.name;
            break;
          case "category":
            result.category = student.category;
            break;
          case "size":
            result.size = student.size;
            break;
          case "grade":
            result.grade = student.grade;
            break;
          case "dateOfBirth":
            result.dateOfBirth = student.dateOfBirth?.toISOString();
            break;
          case "age":
            result.age = age;
            break;
          case "parentName":
            result.parentName = primaryParent?.name || student.parentName;
            break;
          case "parentPhone":
            result.parentPhone = primaryParent?.phone || student.parentPhone;
            break;
          case "parentEmail":
            result.parentEmail = primaryParent?.email || student.parentEmail;
            break;
          case "emergencyContact":
            result.emergencyContact = primaryEmergency?.name || student.emergencyContact;
            break;
          case "emergencyPhone":
            result.emergencyPhone = primaryEmergency?.phone || student.emergencyPhone;
            break;
          case "emergencyRelationship":
            result.emergencyRelationship =
              primaryEmergency?.relationship || student.emergencyRelationship;
            break;
          case "allergies":
            result.allergies = student.allergies;
            break;
          case "medicalNotes":
            result.medicalNotes = student.medicalNotes;
            break;
          case "notes":
            result.notes = student.notes;
            break;
          case "paymentStatus":
            result.paymentStatus = hasPaid ? "paid" : "unpaid";
            break;
          case "attendanceCount":
            result.attendanceCount = student.attendances.length;
            break;
          case "createdAt":
            result.createdAt = student.createdAt.toISOString();
            break;
        }
      }

      return result;
    });

    return NextResponse.json({
      students: transformedStudents,
      generatedAt: new Date().toISOString(),
      filters: {
        category: categoryFilter || undefined,
        teacher: teacherName,
      },
    });
  } catch (error) {
    console.error("Report error:", error);
    return errorResponse(error, "Failed to generate report");
  }
}

