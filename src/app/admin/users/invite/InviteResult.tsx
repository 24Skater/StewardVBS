"use client";

import { useRef } from "react";
import { Alert, AlertDescription, Input } from "@steward-apps/ui";
import CopyButton from "@/components/CopyButton";

export interface InviteOutcome {
  email: string;
  inviteUrl: string;
  delivery: "sent" | "not-set-up" | "failed" | "limited" | "no-address";
}

function message({ delivery, email }: InviteOutcome): string {
  if (delivery === "sent") {
    return `Invitation emailed to ${email}. If it does not arrive, copy the link and send it yourself.`;
  }
  if (delivery === "not-set-up") {
    return `Invitation ready, but not emailed to ${email}: email is not set up. Copy the link and send it yourself.`;
  }
  if (delivery === "no-address") {
    return `Invitation ready, but not emailed to ${email}: this site's address is not set (NEXTAUTH_URL). Copy the link and send it yourself.`;
  }
  if (delivery === "limited") {
    return `Invitation ready, but not emailed to ${email}: too many invitation emails were sent just now. Any link emailed to them before no longer works. Copy this link and send it yourself, or use Send again later.`;
  }
  return `Invitation ready, but the email to ${email} failed. Copy the link and send it yourself.`;
}

/** What the invitation routes answer. */
export interface InviteAnswer {
  invitation: { email: string; inviteUrl: string };
  delivery: InviteOutcome["delivery"];
}

export const outcomeOf = ({ invitation, delivery }: InviteAnswer): InviteOutcome => ({
  email: invitation.email,
  inviteUrl: invitation.inviteUrl,
  delivery,
});

/** Always rendered, so screen readers hear the outcome when it arrives. */
export default function InviteResult({ outcome }: { outcome: InviteOutcome | null }) {
  const link = useRef<HTMLInputElement>(null);
  // With no address configured the server sends a path: this page's own address completes it.
  const url = outcome && new URL(outcome.inviteUrl, window.location.origin).href;

  return (
    <div role="status">
      {outcome && url && (
        // Not an alert too, or it is read out twice.
        <Alert role={undefined} variant={outcome.delivery === "sent" ? "success" : "warning"}>
          <AlertDescription className="space-y-3 wrap-anywhere">
            <p>{message(outcome)}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                ref={link}
                readOnly
                aria-label="Invitation link"
                value={url}
                onFocus={(event) => event.currentTarget.select()}
                className="h-11 min-w-0 flex-1"
              />
              <CopyButton text={url} label="Copy link" source={link} />
            </div>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
