"use client";

import ActionForm from "@/components/ActionForm";
import NewPassword, { newPasswordIn } from "@/components/NewPassword";
import { TextField } from "@/components/form-fields";
import { postJson } from "@/lib/post-json";

interface RegisterFormProps {
  inviteToken: string;
  invitedEmail: string;
}

export default function RegisterForm({ inviteToken, invitedEmail }: RegisterFormProps) {
  async function register(form: FormData): Promise<string | undefined> {
    const { password, refusal } = newPasswordIn(form);
    if (refusal) return refusal;
    const body = { name: form.get("name"), email: form.get("email"), password, inviteToken };
    return (await postJson("/api/auth/register", body)).error;
  }

  return (
    <ActionForm action={register} submitLabel="Create account" doneHref="/auth/signin?registered=true" wide>
      <TextField name="name" label="Name (optional)" autoComplete="name" />
      <TextField
        name="email"
        label="Email address"
        helpText="This email is set by your invitation"
        type="email"
        autoComplete="email"
        defaultValue={invitedEmail}
        readOnly
      />
      <NewPassword helpText="At least 8 characters with uppercase, lowercase, and a number" />
    </ActionForm>
  );
}
