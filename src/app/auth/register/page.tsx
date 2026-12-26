import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { needsSetup } from "@/lib/setup";
import { validateInvitation } from "@/lib/invitations";
import AuthCard from "@/components/AuthCard";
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

const LINK = "font-medium text-link underline";

const SignInLink = ({ children }: { children: string }) => (
  <Link href="/auth/signin" className={LINK}>
    {children}
  </Link>
);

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

  const invitation = params.token ? await validateInvitation(params.token) : null;
  if (!invitation) {
    redirect("/auth/invitation-needed");
  }

  const allowsPasswords = isLocalPasswordLoginAllowed();

  return (
    <AuthCard
      title="Join the team"
      description={
        <>
          You&apos;ve been invited by <strong>{invitation.inviter.name || invitation.inviter.email}</strong> to
          join as <strong>{invitation.role}</strong>.
        </>
      }
      footer={
        <>
          Already have an account? <SignInLink>Sign in</SignInLink>
        </>
      }
    >
      {/* Offered to every invitee: showing it only to people with an account would say who has one. */}
      <details className="rounded-md border border-border px-4">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-foreground">
          I already have an account
        </summary>
        <div className="space-y-4 pb-4 text-sm text-muted">
          {allowsPasswords && (
            <>
              <p>
                If your account has a password, enter it to join. If you do not know it, or you did
                not set it,{" "}
                <Link href="/auth/forgot-password" className={LINK}>
                  reset it
                </Link>{" "}
                first.
              </p>
              <AcceptForm token={invitation.token} />
            </>
          )}
          <p>
            No password on your account? <SignInLink>Sign in</SignInLink> with this email address to join.
          </p>
        </div>
      </details>

      {allowsPasswords ? (
        <RegisterForm inviteToken={invitation.token} invitedEmail={invitation.email} />
      ) : (
        <p className="text-sm text-foreground">
          Password accounts are turned off here.{" "}
          <SignInLink>Sign in with your email address</SignInLink> instead.
        </p>
      )}
    </AuthCard>
  );
}
