import Link from "next/link";
import { Button } from "@steward-apps/ui";
import AuthCard from "@/components/AuthCard";

type Props = {
  searchParams: Promise<{ error?: string }>;
};

const MESSAGES = new Map([
  ["Configuration", "There is a problem with the server configuration."],
  ["AccessDenied", "You do not have permission to sign in."],
  ["Verification", "That sign-in link has expired or has already been used. Ask for a new one."],
]);

export default async function AuthErrorPage({ searchParams }: Props) {
  const { error = "" } = await searchParams;

  return (
    <AuthCard
      title="We could not sign you in"
      description={MESSAGES.get(error) ?? "Something went wrong while signing you in."}
    >
      <div className="flex flex-col gap-3">
        <Button asChild className="min-h-11">
          <Link href="/auth/signin">Try again</Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/">Go home</Link>
        </Button>
      </div>
    </AuthCard>
  );
}
