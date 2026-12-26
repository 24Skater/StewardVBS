"use client";

import { useState } from "react";
import Link from "next/link";
import { Alert, AlertDescription } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import AuthCard from "@/components/AuthCard";
import { TextField } from "@/components/form-fields";
import { postJson } from "@/lib/post-json";

const BACK = (
  <Link href="/auth/signin" className="inline-flex min-h-11 items-center font-medium text-link hover:underline">
    Back to sign in
  </Link>
);

export default function ForgotPasswordPage() {
  const [isSent, setIsSent] = useState(false);

  async function askForLink(form: FormData): Promise<string | undefined> {
    const { error } = await postJson("/api/auth/forgot-password", { email: form.get("email") });
    if (error) return error;
    setIsSent(true);
  }

  if (isSent) {
    return (
      <AuthCard title="Check your email" footer={BACK}>
        <Alert variant="success">
          <AlertDescription>
            If that email is registered, you will receive a reset link within a few minutes.
          </AlertDescription>
        </Alert>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Enter the address you sign in with. We will email you a link to choose a new password."
      footer={BACK}
    >
      <ActionForm action={askForLink} submitLabel="Send reset link" wide>
        <TextField name="email" label="Email address" type="email" autoComplete="email" required />
      </ActionForm>
    </AuthCard>
  );
}
