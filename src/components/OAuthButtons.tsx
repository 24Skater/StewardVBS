"use client";

import { signIn } from "next-auth/react";
import { Button } from "@steward-apps/ui";
import OrLine from "./OrLine";
import { GoogleIcon, MicrosoftIcon } from "./provider-icons";

interface OAuthButtonsProps {
  google: boolean;
  microsoft: boolean;
  callbackUrl?: string;
}

export default function OAuthButtons({ google, microsoft, callbackUrl = "/dashboard" }: OAuthButtonsProps) {
  if (!google && !microsoft) return null;

  const button = (provider: string, name: string, icon: React.ReactNode) => (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 w-full"
      onClick={() => signIn(provider, { callbackUrl })}
    >
      {icon} Sign in with {name}
    </Button>
  );

  return (
    <div className="space-y-3">
      <OrLine>Or continue with</OrLine>
      {google && button("google", "Google", <GoogleIcon />)}
      {microsoft && button("microsoft-entra-id", "Microsoft", <MicrosoftIcon />)}
    </div>
  );
}
