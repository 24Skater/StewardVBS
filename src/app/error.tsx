"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@steward-apps/ui";

/**
 * The root error boundary.
 *
 * VBS had none, so anything thrown during a render reached the user as a bare
 * Next.js crash page. That was survivable while the only errors were bugs; it
 * stopped being survivable once a lapsed subscription became a thing the app
 * throws about, because a church whose bill needs paying should not be shown a
 * stack trace.
 *
 * The message is deliberately vague about the cause. Next replaces an error's
 * message with an opaque digest in production, so anything specific said here
 * would be a guess — the honest thing is to say something went wrong, name the
 * two places worth looking, and log the digest for whoever has the server logs.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[error-boundary]", error.digest ?? error.message);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center px-6 py-16">
      <h1 className="text-h1 text-foreground">Something went wrong</h1>

      <p className="mt-4 text-muted">
        That page could not be loaded. Trying again often works; if it does not,
        the cause is usually either a sign-in that has expired or a subscription
        that needs attention.
      </p>

      {error.digest && (
        <p className="mt-3 font-mono text-xs text-muted">
          Reference: {error.digest}
        </p>
      )}

      <div className="mt-8 flex flex-wrap gap-3">
        <Button type="button" onClick={reset} className="min-h-11">
          Try again
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/billing/required">Check the subscription</Link>
        </Button>
        <Button asChild variant="ghost" className="min-h-11">
          <Link href="/auth/signin">Sign in again</Link>
        </Button>
      </div>
    </div>
  );
}
