"use client";

import ActionForm from "@/components/ActionForm";
import NewPassword, { newPasswordIn } from "@/components/NewPassword";
import { TextField } from "@/components/form-fields";
import { postJson } from "@/lib/post-json";

export default function SetupForm() {
  async function create(form: FormData): Promise<string | undefined> {
    const { password, refusal } = newPasswordIn(form);
    if (refusal) return refusal;
    const [name, email] = ["name", "email"].map((field) => String(form.get(field)).trim());
    return (await postJson("/api/setup", { name, email, password })).error;
  }

  return (
    <ActionForm action={create} submitLabel="Create admin account" doneHref="/auth/signin?setup=complete" wide>
      <TextField name="name" label="Full name" autoComplete="name" required />
      <TextField name="email" label="Email address" type="email" autoComplete="email" required />
      <NewPassword />
    </ActionForm>
  );
}
