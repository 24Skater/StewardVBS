"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Alert, AlertDescription, Button } from "@steward-apps/ui";
import ActionForm from "./ActionForm";
import OAuthButtons from "./OAuthButtons";
import { TextField } from "./form-fields";

interface SignInFormProps {
  google: boolean;
  microsoft: boolean;
  /** Email and password, unless this install has turned it off. */
  passwords: boolean;
  /** Whether a link sent by email could arrive. */
  emailLinks: boolean;
}

const FAILED = "Sign in failed. Please try again.";
const LOCKED = "Too many failed attempts. Wait 15 minutes, then try again.";

/** What just happened, for somebody sent here from another page. */
function arrivalNotice(params: URLSearchParams | null): string | null {
  if (params?.get("setup") === "complete") return "Setup complete! Sign in with your new admin account.";
  if (params?.get("registered") === "true") return "Account created successfully! You can now sign in.";
  if (params?.get("joined") === "true") return "You have joined. Sign in to continue.";
  if (params?.get("message") === "password-reset") return "Your password is changed. Sign in with the new one.";
  return null;
}

async function isLocked(email: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/auth/check-lockout?email=${encodeURIComponent(email)}`);
    return response.ok && (await response.json()).locked === true;
  } catch {
    return false;
  }
}

/** Both return the sentence to show when nobody was signed in. */
export async function sendLink(email: string): Promise<string | undefined> {
  const result = await signIn("email", { email, redirect: false });
  // Auth.js reports a link it could not send as "Configuration".
  if (result?.error) return "We could not email a sign-in link. Try again later, or sign in another way.";
}

export async function checkPassword(email: string, password: string): Promise<string | undefined> {
  const result = await signIn("credentials", { email, password, redirect: false });
  if (result?.error) return (await isLocked(email)) ? LOCKED : "Invalid email or password";
  if (!result?.ok) return FAILED;
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <Alert variant="success">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export default function SignInForm({ google, microsoft, passwords, emailLinks }: SignInFormProps) {
  const router = useRouter();
  const notice = arrivalNotice(useSearchParams());
  const [byPassword, setByPassword] = useState(passwords);
  const [email, setEmail] = useState("");
  const [linkSent, setLinkSent] = useState(false);

  async function submit(form: FormData): Promise<string | undefined> {
    // Read from the form, so what a password manager filled in counts.
    const address = String(form.get("email"));
    try {
      const refusal = byPassword
        ? await checkPassword(address, String(form.get("password")))
        : await sendLink(address);
      if (refusal) return refusal;
    } catch {
      return FAILED;
    }
    if (!byPassword) {
      setLinkSent(true);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  if (linkSent) return <Notice>Check your email for a sign-in link. The link will expire in 24 hours.</Notice>;

  const way = (label: string, isPassword: boolean) => (
    <Button
      type="button"
      variant={byPassword === isPassword ? "primary" : "ghost"}
      aria-pressed={byPassword === isPassword}
      className="min-h-11 flex-1"
      onClick={() => setByPassword(isPassword)}
    >
      {label}
    </Button>
  );

  return (
    <div className="space-y-6">
      {notice && <Notice>{notice}</Notice>}
      {passwords && emailLinks && (
        <div role="group" aria-label="How to sign in" className="flex gap-1 rounded-md border border-border p-1">
          {way("Password", true)}
          {way("Emailed link", false)}
        </div>
      )}
      {/* Drawn again for the other way in, so what it refused goes with it. */}
      <ActionForm key={String(byPassword)} action={submit} submitLabel={byPassword ? "Sign in" : "Email me a link"} wide>
        <TextField
          name="email"
          label="Email address"
          type="email"
          autoComplete="email"
          required
          defaultValue={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {byPassword && (
          <TextField name="password" label="Password" type="password" autoComplete="current-password" required />
        )}
      </ActionForm>
      {byPassword && (
        <Link
          href="/auth/forgot-password"
          className="flex min-h-11 items-center justify-center text-sm font-medium text-link hover:underline"
        >
          Forgot password?
        </Link>
      )}
      <OAuthButtons google={google} microsoft={microsoft} />
    </div>
  );
}
