"use client";

import { useRef, useState } from "react";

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

function InviteLink({ url }: { url: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("Link copied.");
    } catch {
      // Browsers only allow copying on https or localhost.
      input.current?.select();
      setCopied("Could not copy. The link is selected: copy it yourself.");
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={input}
          type="text"
          readOnly
          aria-label="Invitation link"
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-1 text-xs text-[var(--st-fg)]"
        />
        <button
          type="button"
          onClick={copy}
          className="rounded-md bg-[var(--st-primary)] px-3 py-1 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[var(--st-primary)] focus:ring-offset-2"
        >
          Copy link
        </button>
      </div>
      <p className="text-xs">{copied}</p>
    </div>
  );
}

/** Always rendered, so screen readers hear the outcome when it arrives. */
export default function InviteResult({ outcome }: { outcome: InviteOutcome | null }) {
  const tone = outcome?.delivery === "sent" ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900";

  return (
    <div role="status">
      {outcome && (
        <div className={`space-y-2 break-words rounded-md p-4 ${tone}`}>
          <p className="text-sm">{message(outcome)}</p>
          {/* With no address configured the server sends a path: this page's own address completes it. */}
          <InviteLink url={new URL(outcome.inviteUrl, window.location.origin).href} />
        </div>
      )}
    </div>
  );
}
