import { redirect } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { needsSetup } from "@/lib/setup";
import { Alert, AlertDescription } from "@steward-apps/ui";
import AuthCard from "@/components/AuthCard";
import SignInForm from "@/components/SignInForm";
import SsoButton from "@/components/SsoButton";
import { isEmailSetUp } from "@/lib/mail";
import { isLocalPasswordLoginAllowed, isSsoConfigured, ssoButtonLabel } from "@/lib/sso";
import { ArrowLeft } from "lucide-react";

// Rendered per request: this page branches on needsSetup(), which reads the
// database. Statically prerendering it bakes the build-time answer into the
// page — and a production image is built before any admin exists, so the
// baked answer is "redirect to /setup" forever. /setup then redirects back
// here once an admin is created, and nobody can ever sign in.
// /setup and / already do this; these two were missed.
export const dynamic = "force-dynamic";

const canSendMail = () => Boolean(process.env.EMAIL_SERVER) || isEmailSetUp();

/** For a provider button that is not connected to the account: only the ways this install has. */
function otherWayIn(): string {
  const ways = [
    canSendMail() && "an emailed link",
    isLocalPasswordLoginAllowed() && "your password",
  ].filter(Boolean);
  return ways.length ? `Use ${ways.join(" or ")} instead.` : "Ask your administrator how to sign in.";
}

/** Read for each request, not at build time, so one built image serves any install. */
function providerButtons() {
  const { env } = process;
  return {
    sso: isSsoConfigured() ? ssoButtonLabel() : null,
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    microsoft: Boolean(env.AZURE_AD_CLIENT_ID && env.AZURE_AD_CLIENT_SECRET),
    passwords: isLocalPasswordLoginAllowed(),
    // In development the link is written to the log.
    emailLinks: canSendMail() || env.NODE_ENV !== "production",
  };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // Redirect to setup if no admin exists
  const setupRequired = await needsSetup();
  if (setupRequired) {
    redirect("/setup");
  }

  const session = await getSession();
  // A session with no user is somebody signed in who does not belong to this church.
  if (session?.user) {
    redirect("/dashboard");
  }

  const { error } = await searchParams;
  const { churchName, tagline, welcomeMessage } = await getSettings();
  const { sso, ...buttons } = providerButtons();

  return (
    <AuthCard
      title="Sign in"
      description={[tagline, churchName].filter(Boolean).join(" · ")}
      footer={
        <Link href="/" className="inline-flex min-h-11 items-center gap-1 font-medium text-link hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Back to Home
        </Link>
      }
    >
      {welcomeMessage && (
        <p className="rounded-md bg-background p-4 text-sm text-foreground wrap-anywhere">{welcomeMessage}</p>
      )}
      {error === "OAuthAccountNotLinked" && (
        <Alert variant="danger">
          <AlertDescription>That sign-in button is not connected to your account. {otherWayIn()}</AlertDescription>
        </Alert>
      )}
      {/* Single sign-on, when this deployment has an identity provider. */}
      {sso && <SsoButton label={sso} />}
      <Suspense>
        <SignInForm {...buttons} />
      </Suspense>
    </AuthCard>
  );
}
