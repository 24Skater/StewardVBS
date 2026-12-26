import { requireRole } from "@/lib/auth";
import { sendNonMembersAway } from "@/components/MembersOnly";
import AdminNav from "@/components/AdminNav";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await sendNonMembersAway();
  await requireRole("ADMIN");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h1 text-foreground">Admin Panel</h1>
        <p className="mt-1 text-sm text-muted">
          Manage events, users, categories, and settings
        </p>
      </div>

      <AdminNav />

      <div>{children}</div>
    </div>
  );
}
