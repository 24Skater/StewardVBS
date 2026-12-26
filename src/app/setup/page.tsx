import { redirect } from "next/navigation";
import AuthCard from "@/components/AuthCard";
import { needsSetup } from "@/lib/setup";
import SetupForm from "./SetupForm";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  // Block access if setup is already complete
  if (!(await needsSetup())) {
    redirect("/auth/signin");
  }

  return (
    <AuthCard
      title="Create your admin account"
      description="Welcome! This first account can manage users, events, students and every setting."
      footer="This page works once. It closes when the account is made."
    >
      <SetupForm />
    </AuthCard>
  );
}
