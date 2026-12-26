"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import InviteResult, { type InviteOutcome } from "./InviteResult";

interface Invitation {
  id: string;
  email: string;
  role: string;
  expiresAt: Date;
  createdAt: Date;
  inviter: {
    name: string | null;
    email: string;
  };
}

interface InvitationsListProps {
  invitations: Invitation[];
}

export default function InvitationsList({ invitations }: InvitationsListProps) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<InviteOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleResend(id: string) {
    setSendingId(id);
    setOutcome(null);
    setError(null);

    try {
      const response = await fetch("/api/admin/invite/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      const { email, inviteUrl } = result.invitation;
      setOutcome({ email, inviteUrl, delivery: result.delivery });
    } catch {
      setError("Could not send it again. Check your connection and try once more.");
    } finally {
      setSendingId(null);
    }
  }

  async function handleDelete(id: string, email: string) {
    if (!confirm("Are you sure you want to cancel this invitation?")) {
      return;
    }

    setDeletingId(id);
    setError(null);

    try {
      const response = await fetch(`/api/admin/invite?id=${id}`, {
        method: "DELETE",
      });

      if (response.ok) {
        // Its link is dead now.
        setOutcome((shown) => (shown?.email === email ? null : shown));
      } else {
        setError(`Could not cancel the invitation for ${email}. Try again.`);
      }
      // Also after a failure: it may have been used or cancelled elsewhere.
      router.refresh();
    } catch {
      setError("Could not cancel. Check your connection and try once more.");
    } finally {
      setDeletingId(null);
    }
  }

  const roleColors: Record<string, string> = {
    ADMIN: "bg-purple-100 text-purple-800",
    STAFF: "bg-blue-100 text-blue-800",
    VIEWER: "bg-[var(--st-bg)] text-gray-800",
  };

  function formatDate(date: Date) {
    return new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function getTimeRemaining(expiresAt: Date) {
    const now = new Date();
    const expires = new Date(expiresAt);
    // A church owner's invitation is dated year 9999: it waits until it is taken up.
    if (expires.getUTCFullYear() >= 9999) return "Does not expire";
    const diff = expires.getTime() - now.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    if (days > 0) {
      return `${days} day${days !== 1 ? "s" : ""} left`;
    }
    return `${hours} hour${hours !== 1 ? "s" : ""} left`;
  }

  return (
    <div className="space-y-4">
    <InviteResult outcome={outcome} />
    {error && (
      <p role="alert" className="rounded-md bg-red-50 p-4 text-sm text-red-800">{error}</p>
    )}
    <div className="overflow-x-auto rounded-lg border border-[var(--st-border)]">
      <table className="min-w-full divide-y divide-[var(--st-border)]">
        <thead className="bg-[var(--st-bg)]">
          <tr>
            <th className="px-2 py-3 text-left sm:px-4 text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
              Email
            </th>
            <th className="hidden px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)] sm:table-cell">
              Role
            </th>
            <th className="hidden px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)] sm:table-cell">
              Invited By
            </th>
            <th className="hidden px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-[var(--st-muted)] sm:table-cell">
              Expires
            </th>
            <th className="px-2 py-3 text-right sm:px-4 text-xs font-medium uppercase tracking-wider text-[var(--st-muted)]">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--st-border)] bg-[var(--st-surface)]">
          {invitations.map((invitation) => (
            <tr key={invitation.id}>
              <td className="break-all px-2 py-3 sm:px-4 text-sm text-[var(--st-fg)]">
                {invitation.email}
                <span className="block break-normal text-xs text-[var(--st-muted)] sm:hidden">
                  {invitation.role}, {getTimeRemaining(invitation.expiresAt)}
                </span>
              </td>
              <td className="hidden whitespace-nowrap px-4 py-3 text-sm sm:table-cell">
                <span
                  className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${
                    roleColors[invitation.role] || roleColors.VIEWER
                  }`}
                >
                  {invitation.role}
                </span>
              </td>
              <td className="hidden whitespace-nowrap px-4 py-3 text-sm text-[var(--st-muted)] sm:table-cell">
                {invitation.inviter.name || invitation.inviter.email}
              </td>
              <td className="hidden whitespace-nowrap px-4 py-3 text-sm text-[var(--st-muted)] sm:table-cell">
                <span title={formatDate(invitation.expiresAt)}>
                  {getTimeRemaining(invitation.expiresAt)}
                </span>
              </td>
              <td className="whitespace-nowrap px-2 py-3 text-sm sm:px-4">
                <div className="flex flex-col items-end gap-3 sm:flex-row sm:justify-end sm:gap-4">
                  <button
                    type="button"
                    onClick={() => handleResend(invitation.id)}
                    disabled={sendingId === invitation.id}
                    aria-label={`Send again to ${invitation.email}`}
                    className="text-[var(--st-link)] hover:opacity-80 disabled:opacity-50"
                  >
                    {sendingId === invitation.id ? "Sending..." : "Send again"}
                  </button>
                  <button
                    onClick={() => handleDelete(invitation.id, invitation.email)}
                    disabled={deletingId === invitation.id}
                    className="text-red-600 hover:text-red-900 disabled:opacity-50"
                  >
                    {deletingId === invitation.id ? "Canceling..." : "Cancel"}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </div>
  );
}

