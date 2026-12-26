"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert, AlertDescription, Badge, Button, Card,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@steward-apps/ui";
import ConfirmButton from "@/components/ConfirmButton";
import { postJson } from "@/lib/post-json";
import InviteResult, { outcomeOf, type InviteAnswer, type InviteOutcome } from "./InviteResult";

export interface PendingInvitation {
  id: string;
  email: string;
  role: string;
  invitedBy: string;
  /** In words, worked out on the server. */
  expires: string;
}

export default function InvitationsList({ invitations }: { invitations: PendingInvitation[] }) {
  const router = useRouter();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<InviteOutcome | null>(null);
  const [error, setError] = useState("");

  async function sendAgain(id: string) {
    setSendingId(id);
    setOutcome(null);
    setError("");
    const answer = await postJson<InviteAnswer>("/api/admin/invite/resend", { id });
    setOutcome(answer.data ? outcomeOf(answer.data) : null);
    setError(answer.error ?? "");
    setSendingId(null);
  }

  async function cancel({ id, email }: PendingInvitation): Promise<void> {
    setError("");
    const response = await fetch(`/api/admin/invite?id=${id}`, { method: "DELETE" }).catch(() => null);
    // Also after a failure: it may have been used or cancelled elsewhere.
    router.refresh();
    // Said above the list: the row it was about may be gone.
    if (!response?.ok) setError(`Could not cancel the invitation for ${email}. It may have been used already.`);
    // Its link is dead now.
    else setOutcome((shown) => (shown?.email === email ? null : shown));
  }

  return (
    <div className="space-y-4">
      <InviteResult outcome={outcome} />
      {error && (
        <Alert variant="danger">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead className="hidden sm:table-cell">Role</TableHead>
              <TableHead className="hidden md:table-cell">Invited By</TableHead>
              <TableHead className="hidden sm:table-cell">Expires</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invitations.map((invitation) => (
              <TableRow key={invitation.id}>
                <TableCell className="wrap-anywhere">
                  {invitation.email}
                  <span className="block text-muted sm:hidden">
                    {invitation.role}, {invitation.expires}
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <Badge variant="secondary">{invitation.role}</Badge>
                </TableCell>
                <TableCell className="hidden wrap-anywhere text-muted md:table-cell">{invitation.invitedBy}</TableCell>
                <TableCell className="hidden whitespace-nowrap text-muted sm:table-cell">{invitation.expires}</TableCell>
                <TableCell>
                  <div className="flex flex-col items-end sm:flex-row sm:items-center sm:justify-end sm:gap-2">
                    <Button
                      type="button"
                      variant="link"
                      className="min-h-11 px-2"
                      disabled={sendingId === invitation.id}
                      onClick={() => sendAgain(invitation.id)}
                    >
                      {sendingId === invitation.id ? "Sending..." : "Send again"}
                      <span className="sr-only"> to {invitation.email}</span>
                    </Button>
                    <ConfirmButton
                      action={async () => cancel(invitation)}
                      confirmMessage={`Cancel the invitation for ${invitation.email}? Its link stops working.`}
                    >
                      Cancel<span className="sr-only"> the invitation for {invitation.email}</span>
                    </ConfirmButton>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
