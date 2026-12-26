import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { VBS_COLOUR } from "@/lib/brand-colour";
import BrandingForm from "./BrandingForm";
import { saveBranding } from "./actions";

export default async function SettingsPage() {
  await requireRole("ADMIN");
  const settings = await getSettings();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-h2 text-foreground">Branding & Settings</h2>
        <p className="mt-1 text-sm text-muted">
          Your colour, logo and details appear on every page, and on printed badges.
        </p>
      </div>
      <BrandingForm
        save={saveBranding}
        saved={{
          siteName: settings.siteName,
          primaryColor: settings.primaryColor === VBS_COLOUR ? "" : settings.primaryColor,
          logoUrl: settings.logoUrl ?? "",
          churchName: settings.churchName ?? "",
          churchAddress: settings.churchAddress ?? "",
          churchCity: settings.churchCity ?? "",
          churchState: settings.churchState ?? "",
          churchZip: settings.churchZip ?? "",
          churchPhone: settings.churchPhone ?? "",
          churchEmail: settings.churchEmail ?? "",
          churchWebsite: settings.churchWebsite ?? "",
          tagline: settings.tagline ?? "",
          welcomeMessage: settings.welcomeMessage ?? "",
          footerText: settings.footerText ?? "",
          facebookUrl: settings.facebookUrl ?? "",
          instagramUrl: settings.instagramUrl ?? "",
          youtubeUrl: settings.youtubeUrl ?? "",
        }}
      />
    </div>
  );
}
