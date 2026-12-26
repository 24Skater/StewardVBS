"use client";

import { signIn } from "next-auth/react";
import { Button } from "@steward-apps/ui";
import OrLine from "./OrLine";

interface SsoButtonProps {
  label: string;
  callbackUrl?: string;
}

/**
 * Single sign-on, when this deployment has been given an identity provider.
 *
 * Rendered above the sign-in form rather than below it, because it is the
 * recommendation — but on the same screen as every other way in, not behind a
 * disclosure. The paths below it are the ones that still work when the identity
 * provider does not, which is exactly when somebody will be hunting for them.
 */
export default function SsoButton({ label, callbackUrl = "/dashboard" }: SsoButtonProps) {
  return (
    <div className="space-y-6">
      <Button type="button" className="min-h-11 w-full" onClick={() => signIn("auth0", { callbackUrl })}>
        {label}
      </Button>
      <OrLine>Or sign in to this church directly</OrLine>
    </div>
  );
}
