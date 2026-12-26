import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { UserRole, USER_ROLES } from "@/lib/constants";
import { changeRole, removeMember, sentenceIfRefused } from "@/lib/team";
import { ValidationError } from "@/lib/errors";
import RoleSelect from "@/components/RoleSelect";
import ConfirmButton from "@/components/ConfirmButton";
import PageHeader from "@/components/PageHeader";
import { Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";

async function updateUserRole(formData: FormData) {
  "use server";
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");

    const userId = formData.get("userId")?.toString();
    const role = formData.get("role")?.toString();
    if (!userId || !USER_ROLES.includes(role as UserRole)) {
      throw new ValidationError("That change was not understood. Try again.");
    }

    await changeRole(session.user.id, userId, role as UserRole);
    revalidatePath("/admin/users");
  });
}

async function removeUser(userId: string) {
  "use server";
  return sentenceIfRefused(async () => {
    const session = await requireRole("ADMIN");
    await removeMember(session.user.id, userId);
    revalidatePath("/admin/users");
  });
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

  return (
    <div className="space-y-6">
      <PageHeader
        level="h2"
        title="Users"
        description="Accounts are by invitation only. Remove anybody you do not recognise."
      >
        <Button asChild className="min-h-11">
          <Link href="/admin/users/invite">Invite User</Link>
        </Button>
      </PageHeader>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Joined</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="wrap-anywhere">
                  {user.name && <span className="block font-medium text-foreground">{user.name}</span>}
                  <span className="text-muted">{user.email}</span>
                  {!user.emailVerified && (
                    <Badge variant="warning" className="ml-2">
                      Email not verified
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <RoleSelect
                    userId={user.id}
                    userEmail={user.email}
                    currentRole={user.role}
                    updateAction={updateUserRole}
                  />
                </TableCell>
                <TableCell className="hidden whitespace-nowrap md:table-cell">
                  {user.createdAt.toLocaleDateString()}
                </TableCell>
                <TableCell className="text-right">
                  {user.id === session.user.id ? (
                    <span className="text-muted">You</span>
                  ) : (
                    <ConfirmButton
                      action={removeUser.bind(null, user.id)}
                      confirmMessage={`Remove ${user.email}? They lose access at once, and unused invitations to them or sent by them are cancelled. You can invite them again.`}
                    >
                      Remove<span className="sr-only"> {user.email}</span>
                    </ConfirmButton>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
