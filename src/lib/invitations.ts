import "server-only";
import { prisma } from "./prisma";
import { randomBytes } from "crypto";
import { UserRole } from "./constants";
import { requireOrgId } from '@/lib/org-resolve';
import { AppError, ForbiddenError, ValidationError } from "./errors";
import { isReserved } from "./platform/invite-owner";
import { gaveUp, lockTeam } from "./team";

/**
 * Create an invitation for a user to join with a specific role
 * Deletes any existing invitation for the same email
 *
 * One transaction with the check, under the team's lock, so an administrator being
 * removed or demoted while sending cannot leave an invitation behind.
 */
export async function createInvitation(
  email: string,
  role: UserRole,
  invitedBy: string
) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  const normalizedEmail = email.toLowerCase();
  if (isReserved(normalizedEmail)) throw new ValidationError("That address cannot be invited.");

  const orgId = await requireOrgId();

  try {
    return await prisma.$transaction(async (tx) => {
      await lockTeam(tx, orgId);
      if (!(await tx.membership.findFirst({ where: { userId: invitedBy, role: "ADMIN" } }))) {
        throw new ForbiddenError("You are no longer an administrator, so no invitation was made.");
      }
      // Delete existing invitation for this email if any
      await tx.invitation.deleteMany({ where: { email: normalizedEmail } });
      return tx.invitation.create({
        data: { orgId, email: normalizedEmail, role, token, expiresAt, invitedBy },
      });
    });
  } catch (error) {
    if (!gaveUp(error)) throw error;
    throw new AppError("The team was changed at the same moment. Try sending the invitation again.", 409);
  }
}

/**
 * Validate an invitation token and return the invitation if valid
 */
export async function validateInvitation(token: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { token },
    include: {
      inviter: {
        select: { name: true, email: true },
      },
    },
  });

  if (!invitation) return null;
  if (invitation.usedAt) return null;
  if (invitation.expiresAt < new Date()) return null;

  return invitation;
}

/**
 * Get pending invitations for the admin panel
 */
export async function getPendingInvitations() {
  return await prisma.invitation.findMany({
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
}

/**
 * Delete an invitation
 */
export async function deleteInvitation(id: string) {
  await prisma.invitation.delete({
    where: { id },
  });
}

/**
 * Check if there's a valid invitation for an email and return the role
 */
export async function checkInvitationForEmail(email: string): Promise<UserRole | null> {
  const invitation = await prisma.invitation.findUnique({
    where: { orgId_email: { orgId: await requireOrgId(), email: email.toLowerCase() } },
  });

  if (!invitation) return null;
  if (invitation.usedAt) return null;
  if (invitation.expiresAt < new Date()) return null;

  return invitation.role;
}

/**
 * Mark invitation as used by email (called after user signs up)
 */
export async function markInvitationUsedByEmail(email: string) {
  try {
    await prisma.invitation.updateMany({
      where: {
        email: email.toLowerCase(),
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });
  } catch {
    // Ignore if no invitation exists
  }
}

