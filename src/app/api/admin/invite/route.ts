import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createInvitation } from "@/lib/invitations";
import { auditLog } from "@/lib/audit-log";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/lib/constants";
import { deliverInvitation, mailWait } from "@/lib/invite-email";
import { logger } from "@/lib/logger";
import { mailErrorFields } from "@/lib/mail";
import { isMemberOfCurrentOrg } from "@/lib/membership";
import { errorResponse } from "@/lib/error-response";

const inviteSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["ADMIN", "STAFF", "VIEWER"]),
});

export async function POST(req: Request) {
  try {
    const session = await requireRole("ADMIN");

    const body = await req.json();
    const result = inviteSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.errors },
        { status: 400 }
      );
    }

    const { email, role } = result.data;
    const normalizedEmail = email.toLowerCase();

    // Only this church's own team is refused: an account elsewhere gets the same
    // answer as nobody, so the answer does not say who has one.
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser && (await isMemberOfCurrentOrg(existingUser.id))) {
      return NextResponse.json(
        { error: "This person is already on your team" },
        { status: 400 }
      );
    }

    // Over the limit still creates, so nobody is blocked: only the mail stops.
    const wait = await mailWait(normalizedEmail);

    const invitation = await createInvitation(
      normalizedEmail,
      role as UserRole,
      session.user.id
    );

    // Audit log
    await auditLog({
      userId: session.user.id,
      action: "SESSION_CREATED",
      resourceType: "Invitation",
      resourceId: invitation.id,
      details: {
        invitedEmail: normalizedEmail,
        role,
        expiresAt: invitation.expiresAt.toISOString(),
      },
    });

    const { delivery, inviteUrl } = await deliverInvitation(
      invitation,
      session.user.name || session.user.email || "An administrator",
      wait
    );

    return NextResponse.json({
      success: true,
      delivery,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
        inviteUrl,
      },
    });
  } catch (error) {
    // Not the error itself: a database error can quote the address and token.
    logger.error(mailErrorFields(error), "Invitation failed");
    return errorResponse(error, "Failed to create invitation");
  }
}

export async function GET() {
  try {
    await requireRole("ADMIN");

    const invitations = await prisma.invitation.findMany({
      where: {
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        inviter: {
          select: { name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ invitations });
  } catch (error) {
    logger.error(mailErrorFields(error), "Get invitations failed");
    return errorResponse(error, "Failed to get invitations");
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await requireRole("ADMIN");

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Invitation ID required" },
        { status: 400 }
      );
    }

    const invitation = await prisma.invitation.findUnique({
      where: { id },
    });

    if (!invitation) {
      return NextResponse.json(
        { error: "Invitation not found" },
        { status: 404 }
      );
    }

    await prisma.invitation.delete({
      where: { id },
    });

    await auditLog({
      userId: session.user.id,
      action: "SESSION_DELETED",
      resourceType: "Invitation",
      resourceId: id,
      details: { email: invitation.email },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error(mailErrorFields(error), "Delete invitation failed");
    return errorResponse(error, "Failed to delete invitation");
  }
}

