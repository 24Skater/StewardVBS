import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { auditLog } from "@/lib/audit-log";
import { validateInvitation } from "@/lib/invitations";
import { BCRYPT_ROUNDS } from "@/lib/constants";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { currentOrgId } from "@/lib/org-resolve";
import { isLocalPasswordLoginAllowed } from "@/lib/sso";
import { dropOwnerInvitations, isReserved } from "@/lib/platform/invite-owner";
import { lockTeam } from "@/lib/team";

const REGISTER_WINDOW_MS = 15 * 60 * 1000;
const REGISTER_MAX_REQUESTS = 10;

const NEED_INVITATION = "You need an invitation. Ask an administrator for a new one.";

const registerSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
      message: "Password must contain uppercase, lowercase, and a number",
    }),
  name: z.string().max(100).optional(),
  inviteToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    if (!isLocalPasswordLoginAllowed()) {
      return NextResponse.json(
        { error: "Password accounts are turned off here. Sign in with your email address instead." },
        { status: 403 }
      );
    }

    const identifier = `register:${getClientIdentifier(req)}`;
    const rateLimit = await checkRateLimit(identifier, {
      windowMs: REGISTER_WINDOW_MS,
      maxRequests: REGISTER_MAX_REQUESTS,
    });

    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfter ?? 60) },
        }
      );
    }

    // Registering means joining a church, so there has to be one. On a fresh
    // install there is not until the first-run wizard has run — answer that
    // plainly rather than letting requireOrgId() throw into a 500.
    const orgId = await currentOrgId();
    if (!orgId) {
      return NextResponse.json(
        { error: "This site is not set up yet." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const result = registerSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.errors },
        { status: 400 }
      );
    }

    const { email, password, name, inviteToken } = result.data;
    const normalizedEmail = email.toLowerCase();

    // Before anything that looks the address up: without an invitation the
    // answer must be the same whether or not it has an account.
    const invitation = inviteToken ? await validateInvitation(inviteToken) : null;
    if (!invitation || isReserved(normalizedEmail)) {
      return NextResponse.json(
        { error: NEED_INVITATION },
        { status: 403 }
      );
    }
    if (invitation.email !== normalizedEmail) {
      return NextResponse.json(
        { error: "This invitation is for a different email address." },
        { status: 400 }
      );
    }
    const assignedRole = invitation.role;

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      // Don't reveal if user exists - return generic error
      return NextResponse.json(
        { error: "Registration failed. Please try again or sign in." },
        { status: 400 }
      );
    }

    // Hash password with bcrypt (12 rounds as specified in requirements)
    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // The login is global; the role is this person's place in this church. Both
    // in one transaction, because a login with no membership can sign in
    // nowhere and would be a dead account.
    const user = await prisma.$transaction(async (tx) => {
      if (assignedRole === "ADMIN") await lockTeam(tx, orgId);

      // Claimed before anything is made: it may have been cancelled, or have
      // run out, since it was read.
      const claimed = await tx.invitation.updateMany({
        where: { token: invitation.token, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (!claimed.count) return null;

      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          password: hashedPassword,
          name: name || null,
          emailVerified: new Date(), // Consider email verified for credentials users
        },
      });

      await tx.membership.create({
        data: { userId: created.id, orgId, role: assignedRole },
      });
      if (assignedRole === "ADMIN") await dropOwnerInvitations(tx, orgId);

      return created;
    });

    if (!user) {
      return NextResponse.json({ error: NEED_INVITATION }, { status: 403 });
    }

    // Audit log the registration
    await auditLog({
      userId: user.id,
      action: "SESSION_CREATED",
      resourceType: "User",
      resourceId: user.id,
      details: {
        method: "credentials_register",
        email: normalizedEmail,
        role: assignedRole,
        invitedBy: invitation.invitedBy,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Account created successfully. You can now sign in.",
    });
  } catch (error) {
    logger.error({ err: error }, "Registration error");
    return NextResponse.json(
      { error: "Registration failed. Please try again." },
      { status: 500 }
    );
  }
}

