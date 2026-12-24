import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deliverInvitation, mailWait } from "@/lib/invite-email";
import { logger } from "@/lib/logger";
import { mailErrorFields } from "@/lib/mail";
import { errorResponse } from "@/lib/error-response";

const schema = z.object({ id: z.string().min(1) });
export async function POST(req: Request) {
  try {
    await requireRole("ADMIN");

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invitation ID required" }, { status: 400 });
    }

    // Scoped to this church by lib/prisma.ts.
    const invitation = await prisma.invitation.findUnique({
      where: { id: parsed.data.id },
      include: { inviter: { select: { name: true, email: true } } },
    });
    if (!invitation || invitation.usedAt || invitation.expiresAt < new Date()) {
      return NextResponse.json(
        { error: "This invitation was used, cancelled or has expired. Create a new one." },
        { status: 404 }
      );
    }

    const wait = await mailWait(invitation.email);
    if (wait) {
      const minutes = Math.ceil(wait / 60);
      return NextResponse.json(
        { error: `Too many invitation emails were sent. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` },
        { status: 429 }
      );
    }

    const { inviter, id, email, role, expiresAt } = invitation;
    const { delivery, inviteUrl } = await deliverInvitation(invitation, inviter.name || inviter.email);

    return NextResponse.json({
      success: true,
      delivery,
      invitation: { id, email, role, expiresAt, inviteUrl },
    });
  } catch (error) {
    logger.error(mailErrorFields(error), "Resend invitation failed");
    return errorResponse(error, "Failed to send the invitation again");
  }
}
