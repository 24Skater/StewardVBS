import { redirect } from "next/navigation";
import Link from "next/link";
import { Button } from "@steward-apps/ui";
import AuthCard from "@/components/AuthCard";
import { needsSetup } from "@/lib/setup";
import { hostedBy } from "@/lib/platform-domain";

export const dynamic = "force-dynamic";

/** Where everybody without a membership or a good invitation ends up. */
export default async function InvitationNeededPage() {
  if (await needsSetup()) {
    redirect("/setup");
  }

  return (
    <AuthCard title="You need an invitation">
      <div className="space-y-3 text-sm text-foreground">
        <p>
          Accounts here are by invitation. Ask an administrator to invite you, then open the link in
          the invitation. If your link has stopped working, ask for a new one.
        </p>
        {hostedBy() && <p>If you just signed up, open the invitation we emailed you.</p>}
        <p className="text-muted">Already have an account here? Sign in the way you did before.</p>
      </div>
      <Button asChild className="min-h-11 w-full">
        <Link href="/auth/signin">Sign in</Link>
      </Button>
    </AuthCard>
  );
}
