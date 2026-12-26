import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { Button, Card } from "@steward-apps/ui";
import { EmailLink, PhoneLink } from "@/components/person";
import { getSession } from "@/lib/auth";
import { eventDates } from "@/lib/date-utils";
import { getActiveEvent } from "@/lib/event";
import { getSettings } from "@/lib/settings";
import { needsSetup } from "@/lib/setup";

// Force dynamic rendering to avoid build-time Prisma calls
export const dynamic = "force-dynamic";

export default async function Home() {
  // Redirect to setup if no admin exists
  if (await needsSetup()) redirect("/setup");

  const [settings, session, event] = await Promise.all([getSettings(), getSession(), getActiveEvent().catch(() => null)]);
  const formUrl = settings.googleFormsEnabled ? settings.googleFormsUrl : null;
  const canAsk = settings.churchPhone || settings.churchEmail;
  const dates = event && eventDates(event);

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-10 py-6 sm:py-14 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0">
        {settings.logoUrl && <img src={settings.logoUrl} alt="" className="mb-6 h-20 w-auto max-w-full object-contain" />}
        {settings.churchName && <p className="mb-2 text-lg text-muted">{settings.churchName} presents</p>}
        <h1 className="text-display text-foreground wrap-anywhere">{settings.siteName}</h1>
        {settings.tagline && <p className="mt-3 text-xl text-muted">{settings.tagline}</p>}
        {settings.welcomeMessage && (
          <p className="mt-6 max-w-prose whitespace-pre-line text-lg text-foreground wrap-anywhere">
            {settings.welcomeMessage}
          </p>
        )}
      </div>

      <Card className="min-w-0 overflow-hidden">
        <div className="bg-primary p-6 text-primary-fg">
          <CalendarDays className="mb-4 size-8" aria-hidden />
          <h2 className="text-h2 wrap-anywhere">
            {event ? event.theme || `Vacation Bible School ${event.year}` : "Dates coming soon"}
          </h2>
          {event && <p className="mt-1">{dates || event.year}</p>}
        </div>
        <div className="space-y-4 p-6">
          {formUrl && (
            <Button asChild className="min-h-12 w-full text-base">
              <a href={formUrl} target="_blank" rel="noopener noreferrer">
                Register Now<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          )}
          {!formUrl && canAsk && (
            <div>
              <p className="text-sm text-foreground">
                {event ? "To register your child, contact us:" : "Questions? Contact us:"}
              </p>
              {settings.churchPhone && <PhoneLink number={settings.churchPhone} />}
              {settings.churchEmail && <EmailLink address={settings.churchEmail} />}
            </div>
          )}
          <Button asChild variant="outline" className="min-h-11 w-full">
            {session?.user ? <Link href="/dashboard">Go to Dashboard</Link> : <Link href="/auth/signin">Staff Sign In</Link>}
          </Button>
        </div>
      </Card>
    </div>
  );
}
