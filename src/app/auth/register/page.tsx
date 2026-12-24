import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { needsSetup } from "@/lib/setup";
import { validateInvitation } from "@/lib/invitations";
import RegisterForm from "./RegisterForm";
import AcceptForm from "./AcceptForm";
import { isLocalPasswordLoginAllowed } from "@/lib/sso";
import Link from "next/link";

// Rendered per request: this page branches on needsSetup(), which reads the
// database. Statically prerendering it bakes the build-time answer into the
// page — and a production image is built before any admin exists, so the
// baked answer is "redirect to /setup" forever. /setup then redirects back
// here once an admin is created, and nobody can ever sign in.
// /setup and / already do this; these two were missed.
export const dynamic = "force-dynamic";

interface RegisterPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  // Redirect to setup if no admin exists
  const setupRequired = await needsSetup();
  if (setupRequired) {
    redirect("/setup");
  }

  const session = await getSession();
  const params = await searchParams;

  // A session with no user is somebody signed in who does not belong to this church.
  if (session?.user) {
    redirect("/dashboard");
  }

  const settings = await getSettings();

  // Check if there's a valid invitation token
  let invitation = null;
  if (params.token) {
    invitation = await validateInvitation(params.token);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--st-bg)]">
      <div className="w-full max-w-md space-y-6 rounded-xl bg-[var(--st-surface)] p-8 shadow-lg border border-[var(--st-border)]">
        {/* Logo and Branding */}
        <div className="text-center">
          {settings.logoUrl && (
            <div className="flex justify-center mb-4">
              <img
                src={settings.logoUrl}
                alt={settings.siteName}
                className="h-12 w-auto"
              />
            </div>
          )}
          <h1 className="text-3xl font-bold text-[var(--st-primary)]">
            {settings.siteName}
          </h1>
          <p className="mt-2 text-sm text-[var(--st-muted)]">
            {invitation
              ? "You've been invited to join"
              : "Create your account"}
          </p>
        </div>

        {invitation && (
          <div className="rounded-md bg-[var(--st-surface)] border border-[var(--st-border)] p-4">
            <p className="text-sm text-[var(--st-fg)]">
              You&apos;ve been invited by{" "}
              <strong>{invitation.inviter.name || invitation.inviter.email}</strong>{" "}
              to join as <strong>{invitation.role}</strong>.
            </p>
          </div>
        )}

        {/* Offered to every invitee: showing it only to people with an account would say who has one. */}
        {invitation && (
          <details className="rounded-md border border-[var(--st-border)] p-4">
            <summary className="cursor-pointer text-sm font-medium text-[var(--st-fg)]">
              I already have an account
            </summary>
            <div className="mt-3 space-y-3">
              {isLocalPasswordLoginAllowed() ? (
                <>
                  <p className="text-sm text-[var(--st-muted)]">
                    If your account has a password, enter it to join. If you do not know it, or
                    you did not set it,{" "}
                    <Link href="/auth/forgot-password" className="font-medium text-[var(--st-link)]">
                      reset it
                    </Link>{" "}
                    first.
                  </p>
                  <AcceptForm token={invitation.token} />
                </>
              ) : null}
              <p className="text-sm text-[var(--st-muted)]">
                No password on your account?{" "}
                <Link href="/auth/signin" className="font-medium text-[var(--st-link)]">
                  Sign in
                </Link>{" "}
                with this email address to join.
              </p>
            </div>
          </details>
        )}

        {isLocalPasswordLoginAllowed() ? (
          <RegisterForm
            inviteToken={params.token}
            invitedEmail={invitation?.email}
            invitedRole={invitation?.role}
          />
        ) : (
          <p className="text-center text-sm text-[var(--st-fg)]">
            Password accounts are turned off here.{" "}
            <Link href="/auth/signin" className="font-medium text-[var(--st-link)] underline">
              Sign in with your email address
            </Link>{" "}
            instead.
          </p>
        )}

        <p className="text-center text-sm text-[var(--st-muted)]">
          Already have an account?{" "}
          <Link
            href="/auth/signin"
            className="font-medium text-[var(--st-link)] hover:opacity-80"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
