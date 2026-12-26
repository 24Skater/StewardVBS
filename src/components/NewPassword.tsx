"use client";

import { TextField } from "./form-fields";

export const MIN_PASSWORD = 8;

/** The new password in a form, or why it cannot be used. */
export function newPasswordIn(form: FormData): { password: string; refusal?: string } {
  const password = String(form.get("password") ?? "");
  if (password.length < MIN_PASSWORD) {
    return { password, refusal: `Password must be at least ${MIN_PASSWORD} characters` };
  }
  return password === form.get("confirmPassword") ? { password } : { password, refusal: "Passwords do not match" };
}

type Props = { label?: string; helpText?: string };

export default function NewPassword({ label = "Password", helpText = `At least ${MIN_PASSWORD} characters` }: Props) {
  const both = { type: "password", autoComplete: "new-password", required: true };
  return (
    <>
      <TextField name="password" label={label} helpText={helpText} minLength={MIN_PASSWORD} {...both} />
      <TextField name="confirmPassword" label="Confirm password" {...both} />
    </>
  );
}
