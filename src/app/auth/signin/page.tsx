import { redirect } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { needsSetup } from "@/lib/setup";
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

/** For a provider button that is not connected to the account: only the ways this install has. */
function otherWayIn(): string {
  const ways = [
    (process.env.EMAIL_SERVER || isEmailSetUp()) && "an emailed link",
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
  };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string; error?: string }>;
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

  const resolvedParams = await searchParams;
  const setupComplete = resolvedParams.setup === "complete";
  const settings = await getSettings();
  const { sso, ...buttons } = providerButtons();

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--st-bg)]">
      <div className="w-full max-w-md space-y-6 rounded-xl bg-[var(--st-surface)] p-8 shadow-lg">
        {/* Setup Complete Message */}
        {setupComplete && (
          <div className="rounded-md bg-green-50 border border-green-200 p-4">
            <div className="flex">
              <div className="flex-shrink-0">
                <svg className="h-5 w-5 text-green-400" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-green-800">
                  Setup complete! Sign in with your new admin account.
                </p>
              </div>
            </div>
          </div>
        )}

        {resolvedParams.error === "OAuthAccountNotLinked" && (
          <p role="alert" className="rounded-md bg-red-50 p-4 text-sm text-red-800">
            That sign-in button is not connected to your account. {otherWayIn()}
          </p>
        )}

        {/* Logo and Branding */}
        <div className="text-center">
          {settings.logoUrl && (
            <div className="flex justify-center mb-4">
              <img
                src={settings.logoUrl}
                alt={settings.siteName}
                className="h-16 w-auto"
              />
            </div>
          )}
          <h1 className="text-3xl font-bold text-[var(--st-primary)]">
            {settings.siteName}
          </h1>
          {settings.tagline && (
            <p className="mt-1 text-sm text-[var(--st-muted)]">{settings.tagline}</p>
          )}
          {settings.churchName && (
            <p className="mt-2 text-sm text-[var(--st-fg)]">{settings.churchName}</p>
          )}
          <p className="mt-4 text-sm text-[var(--st-muted)]">
            Sign in to your account
          </p>
        </div>

        {/* Welcome Message */}
        {settings.welcomeMessage && (
          <div className="rounded-lg bg-[var(--st-bg)] p-4 text-center">
            <p className="text-sm text-[var(--st-muted)]">{settings.welcomeMessage}</p>
          </div>
        )}

        {/* Single sign-on, when this deployment has an identity provider */}
        {sso && <SsoButton label={sso} />}

        {/* Sign In Form */}
        <Suspense fallback={<div className="text-center text-[var(--st-muted)]">Loading...</div>}>
          <SignInForm {...buttons} />
        </Suspense>

        {/* Back to Home */}
        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm text-[var(--st-muted)] hover:text-[var(--st-fg)]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
