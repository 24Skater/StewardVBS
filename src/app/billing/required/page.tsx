import Link from "next/link";
import { Button } from "@steward-apps/ui";

export const dynamic = "force-dynamic";

/**
 * Where a church lands when its subscription no longer covers VBS.
 *
 * Deliberately a real page rather than a bare 402. The church reading this is a
 * customer who wants to keep using the thing, and the useful response is to say
 * plainly what happened, promise their data is still there, and point at the
 * one place that fixes it.
 *
 * It is in the gate's bypass list: gating the page the gate redirects to would
 * loop.
 */
export default function BillingRequiredPage() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-wider text-muted">
        Subscription
      </p>

      <h1 className="mt-3 text-h1 text-foreground">
        This church&rsquo;s VBS subscription needs attention
      </h1>

      <p className="mt-4 text-muted">
        Steward VBS is read-only right now, which means your registrations,
        students and attendance are all still here &mdash; you can look at them
        and export them, but not change them.
      </p>

      <p className="mt-3 text-muted">
        Nothing has been deleted. An administrator can restore full access from
        the Steward console.
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/reports">Export our data</Link>
        </Button>
        <Button asChild variant="ghost" className="min-h-11">
          <Link href="/">Back to the start</Link>
        </Button>
      </div>
    </div>
  );
}
