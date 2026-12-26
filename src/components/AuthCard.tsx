"use client";

import { Card } from "@steward-apps/ui";
import { useBranding } from "./BrandingProvider";

type Props = {
  title: string;
  description?: React.ReactNode;
  /** Small print below the card. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
};

/** A page for somebody not signed in yet: the church's logo and name, and one thing to do. */
export default function AuthCard({ title, description, footer, children }: Props) {
  const { logoUrl, siteName } = useBranding();
  return (
    <div className="mx-auto w-full max-w-md space-y-6 py-4 sm:py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        {logoUrl && <img src={logoUrl} alt="" className="h-16 w-auto max-w-full object-contain" />}
        <p className="text-lg font-semibold text-foreground wrap-anywhere">{siteName}</p>
      </div>
      <Card className="space-y-6 border-t-4 border-t-primary p-6 sm:p-8">
        <div className="space-y-2">
          <h1 className="text-h1 text-foreground">{title}</h1>
          {description && <div className="text-sm text-muted wrap-anywhere">{description}</div>}
        </div>
        {children}
      </Card>
      {footer && <div className="text-center text-sm text-muted">{footer}</div>}
    </div>
  );
}
