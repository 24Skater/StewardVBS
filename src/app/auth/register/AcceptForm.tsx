"use client";

import ActionForm from "@/components/ActionForm";
import { TextField } from "@/components/form-fields";
import { postJson } from "@/lib/post-json";

/** For somebody who already signs in here or at another church. */
export default function AcceptForm({ token }: { token: string }) {
  const join = async (form: FormData): Promise<string | undefined> =>
    (await postJson("/api/auth/accept-invite", { token, password: form.get("existing-password") })).error;

  return (
    <ActionForm action={join} submitLabel="Join with this account" doneHref="/auth/signin?joined=true" wide>
      <TextField
        name="existing-password"
        label="Your current password"
        type="password"
        autoComplete="current-password"
        required
      />
    </ActionForm>
  );
}
