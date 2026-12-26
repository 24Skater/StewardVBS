import { redirect } from "next/navigation";
import Link from "next/link";
import { needsSetup } from "@/lib/setup";
import { getSettings } from "@/lib/settings";
import { hostedBy } from "@/lib/platform-domain";

export const dynamic = "force-dynamic";

/** Where everybody without a membership or a good invitation ends up. */
export default async function InvitationNeededPage() {
  if (await needsSetup()) {
    redirect("/setup");
  }
  const { siteName } = await getSettings();

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--st-bg)]">
      <div className="w-full max-w-md space-y-4 rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] p-8 text-center shadow-lg">
        <p className="text-sm text-[var(--st-muted)]">{siteName}</p>
        <h1 className="text-2xl font-bold text-[var(--st-primary)]">You need an invitation</h1>
        <p className="text-sm text-[var(--st-fg)]">
          Accounts here are by invitation. Ask an administrator to invite you, then open the link in
          the invitation. If your link has stopped working, ask for a new one.
        </p>
        {hostedBy() && (
          <p className="text-sm text-[var(--st-fg)]">
            If you just signed up, open the invitation we emailed you.
          </p>
        )}
        <p className="text-sm text-[var(--st-muted)]">
          Already have an account here? Sign in the way you did before.
        </p>
        <p>
          <Link href="/auth/signin" className="font-medium text-[var(--st-link)] underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
