import { Alert, AlertDescription } from "@steward-apps/ui";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { requireRole } from "@/lib/auth";
import { getPendingInvitations } from "@/lib/invitations";
import InviteForm from "./InviteForm";
import InvitationsList from "./InvitationsList";

const HOUR_MS = 60 * 60 * 1000;
const HOURS_PER_DAY = 24;

/** A church owner's invitation is dated year 9999: it waits until it is taken up. */
const neverExpires = (at: Date) => at.getUTCFullYear() >= 9999;

function timeLeft(expiresAt: Date): string {
  if (neverExpires(expiresAt)) return "Does not expire";
  const hours = Math.floor((expiresAt.getTime() - Date.now()) / HOUR_MS);
  const days = Math.floor(hours / HOURS_PER_DAY);
  const [count, unit] = days > 0 ? [days, "day"] : [hours, "hour"];
  return `${count} ${unit}${count === 1 ? "" : "s"} left`;
}

export default async function InviteUserPage() {
  await requireRole("ADMIN");

  const pending = await getPendingInvitations();
  const invitations = pending.map(({ id, email, role, expiresAt, inviter }) => ({
    id,
    email,
    role,
    invitedBy: inviter.name || inviter.email,
    expires: timeLeft(expiresAt),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        level="h2"
        title="Invite User"
        description="Send an invitation to a new user with a pre-assigned role."
        back={{ href: "/admin/users", label: "Back to Users" }}
      />

      <Section title="New Invitation">
        <InviteForm />
      </Section>

      {invitations.length > 0 && (
        <Section title={`Pending Invitations (${invitations.length})`}>
          <InvitationsList invitations={invitations} />
        </Section>
      )}

      <Alert role={undefined} variant="info">
        <AlertDescription>
          {pending.some(({ expiresAt }) => neverExpires(expiresAt))
            ? 'Invitations expire after 7 days unless marked "Does not expire".'
            : "Invitations expire after 7 days."}{" "}
          The invited user gets the assigned role when they sign up with the invitation link.
        </AlertDescription>
      </Alert>
    </div>
  );
}
