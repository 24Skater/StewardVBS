"use client";

import { useParams } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import AuthCard from "@/components/AuthCard";
import NewPassword, { newPasswordIn } from "@/components/NewPassword";
import { postJson } from "@/lib/post-json";

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();

  async function reset(form: FormData): Promise<string | undefined> {
    const { password, refusal } = newPasswordIn(form);
    return refusal ?? (await postJson("/api/auth/reset-password", { token, password })).error;
  }

  return (
    <AuthCard title="Set a new password">
      <ActionForm action={reset} submitLabel="Reset password" doneHref="/auth/signin?message=password-reset" wide>
        <NewPassword label="New password" />
      </ActionForm>
    </AuthCard>
  );
}
