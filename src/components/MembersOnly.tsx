import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

/**
 * A session without a user opens no staff page. Redirecting from the layout
 * stops the page before its requireRole() turns that into a 500.
 */
export async function sendNonMembersAway() {
  const session = await getSession();
  if (session && !session.user) {
    redirect(session.noMembership ? "/auth/invitation-needed" : "/auth/signin");
  }
}

/** The layout of every staff folder. Nobody signed in at all is the middleware's job. */
export default async function MembersOnly({ children }: { children: React.ReactNode }) {
  await sendNonMembersAway();
  return <>{children}</>;
}
