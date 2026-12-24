import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { UserRole } from "@/lib/constants";
import { ValidationError } from "@/lib/errors";
import { auditLog } from "@/lib/audit-log";
import RoleSelect from "@/components/RoleSelect";
import ConfirmButton from "@/components/ConfirmButton";

async function updateUserRole(formData: FormData) {
  "use server";
  const session = await requireRole("ADMIN");

  const userId = formData.get("userId")?.toString();
  const role = formData.get("role")?.toString();

  if (!userId) {
    throw new ValidationError("User ID required");
  }
  
  // Validate role
  if (!role || !["ADMIN", "STAFF", "VIEWER"].includes(role)) {
    throw new ValidationError("Invalid role specified");
  }

  // Scoped to this church, so an admin here cannot change a role at another.
  const targetMembership = await prisma.membership.findFirst({
    where: { userId },
    select: { id: true, role: true, user: { select: { id: true, email: true } } },
  });

  if (!targetMembership) {
    throw new ValidationError("User not found");
  }

  const targetUser = { ...targetMembership.user, role: targetMembership.role };

  // Prevent self-demotion (admin cannot remove their own admin role)
  if (userId === session.user.id && role !== "ADMIN") {
    throw new ValidationError("You cannot remove your own admin role");
  }

  // Prevent removing last admin
  if (targetUser.role === "ADMIN" && role !== "ADMIN") {
    const adminCount = await prisma.membership.count({
      where: { role: "ADMIN" },
    });
    if (adminCount <= 1) {
      throw new ValidationError("Cannot remove the last admin user");
    }
  }

  await prisma.membership.update({
    where: { id: targetMembership.id },
    data: { role: role as UserRole },
  });

  // The role lives on the membership now, but the session that caches it hangs
  // off the login, so the bump still belongs on the user.
  await prisma.user.update({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
  });

  // Audit log
  await auditLog({
    userId: session.user.id,
    action: "USER_ROLE_CHANGED",
    resourceType: "User",
    resourceId: userId,
    details: {
      targetUserEmail: targetUser.email,
      oldRole: targetUser.role,
      newRole: role,
    },
  });

  revalidatePath("/admin/users");
}

/**
 * Takes away this church's membership only. The account is global, so it stays,
 * and without a membership it opens nothing here.
 */
async function removeUser(userId: string) {
  "use server";
  const session = await requireRole("ADMIN");

  // The one removing is an admin and stays, so there is always one left.
  if (userId === session.user.id) {
    throw new ValidationError("You cannot remove yourself");
  }

  // Scoped to this church, like the role change above.
  const membership = await prisma.membership.findFirst({
    where: { userId },
    select: { id: true, role: true, user: { select: { email: true } } },
  });
  if (!membership) {
    throw new ValidationError("User not found");
  }

  await prisma.membership.delete({ where: { id: membership.id } });
  await auditLog({
    userId: session.user.id,
    action: "USER_REMOVED",
    resourceType: "User",
    resourceId: userId,
    details: { targetUserEmail: membership.user.email, oldRole: membership.role },
  });

  revalidatePath("/admin/users");
}

export default async function UsersPage() {
  const session = await requireRole("ADMIN");
  // Memberships, not users. `user.findMany()` is unscoped by design — a login
  // is global — so listing users directly would show this church every other
  // church's staff. The membership is the church-shaped half, and the guard
  // scopes it.
  const memberships = await prisma.membership.findMany({
    orderBy: { createdAt: "desc" },
    include: { user: true },
  });

  const users = memberships.map((membership) => ({
    ...membership.user,
    role: membership.role,
  }));

  const roleColors: Record<string, string> = {
    ADMIN: "bg-purple-100 text-purple-800",
    STAFF: "bg-blue-100 text-blue-800",
    VIEWER: "bg-[var(--st-bg)] text-gray-800",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-[var(--st-fg)]">Users</h2>
          <p className="mt-1 text-sm text-[var(--st-muted)]">
            Manage user accounts and roles.
          </p>
        </div>
        <Link
          href="/admin/users/invite"
          className="rounded-md bg-[var(--st-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--st-primary)]/90"
        >
          Invite User
        </Link>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)]">
        <table className="min-w-full divide-y divide-[var(--st-border)]">
          <thead className="bg-[var(--st-bg)]">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
                Name
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
                Email
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
                Role
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
                Status
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
                Created
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--st-border)] bg-[var(--st-surface)]">
            {users.map((user) => (
              <tr key={user.id}>
                <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-[var(--st-fg)]">
                  {user.name || "—"}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-[var(--st-muted)]">
                  {user.email}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm">
                  <RoleSelect
                    userId={user.id}
                    userEmail={user.email}
                    currentRole={user.role}
                    roleColors={roleColors}
                    updateAction={updateUserRole}
                  />
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm">
                  {user.emailVerified ? (
                    <span className="inline-flex rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-800">
                      Verified
                    </span>
                  ) : (
                    <span className="inline-flex rounded-full bg-yellow-100 px-2 py-1 text-xs font-semibold text-yellow-800">
                      Pending
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-[var(--st-muted)]">
                  {new Date(user.createdAt).toLocaleDateString()}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                  {user.id === session.user.id ? (
                    <span className="text-[var(--st-muted)]">—</span>
                  ) : (
                    <ConfirmButton
                      action={removeUser.bind(null, user.id)}
                      confirmMessage={`Remove ${user.email}? They lose access at once. You can invite them again.`}
                    >
                      Remove<span className="sr-only"> {user.email}</span>
                    </ConfirmButton>
                  )}
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-sm text-[var(--st-muted)]">
                  No users yet. Use Invite User to add one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
        <p className="text-sm text-blue-800">
          <strong>Note:</strong> Accounts are by invitation only. Use the &quot;Invite User&quot;
          button, and remove anybody you do not recognise.
        </p>
      </div>
    </div>
  );
}
