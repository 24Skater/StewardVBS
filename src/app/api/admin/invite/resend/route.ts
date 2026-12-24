import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { deliverInvitation } from "@/lib/invite-email";
import { logger } from "@/lib/logger";
import { mailErrorFields } from "@/lib/mail";

const schema = z.object({ id: z.string().min(1) });
const LIMIT = { windowMs: 10 * 60 * 1000, maxRequests: 3 };

/** Seconds to wait, or 0 to go ahead. */
async function retryAfter(id: string): Promise<number> {
  try {
    const result = await checkRateLimit(`invite-resend:${id}`, LIMIT);
    return result.success ? 0 : (result.retryAfter ?? LIMIT.windowMs / 1000);
  } catch {
    // An install without Redis can still resend: only signed-in admins get here.
    logger.warn("Resend limit not checked: Redis is unavailable");
    return 0;
  }
}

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

    const wait = await retryAfter(invitation.id);
    if (wait) {
      const minutes = Math.ceil(wait / 60);
      return NextResponse.json(
        { error: `Already sent a few times. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` },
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
    return NextResponse.json({ error: "Failed to send the invitation again" }, { status: 500 });
  }
}
