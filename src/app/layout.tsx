import "./globals.css";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { SessionProvider } from "@/components/SessionProvider";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { BrandingProvider } from "@/components/BrandingProvider";
import { churchTheme, type Theme } from "@/lib/brand-colour";
import { pictureIn } from "@/lib/logo";
import { getSettings, type AppSettings } from "@/lib/settings";

const DEFAULT_ICON = "/favicon.svg";

/** Every page wears the church's branding, so none can be made once, at build time, for all of them. */
export const dynamic = "force-dynamic";

const iconFor = ({ logoUrl, updatedAt }: AppSettings) =>
  logoUrl && pictureIn(logoUrl) ? `/api/branding/icon?v=${updatedAt.getTime()}` : DEFAULT_ICON;

export async function generateMetadata(): Promise<Metadata> {
  try {
    const settings = await getSettings();
    return {
      title: settings.siteName,
      description: settings.tagline || "Vacation Bible School Management",
      icons: { icon: iconFor(settings) },
    };
  } catch {
    return {
      title: "Steward VBS",
      description: "Vacation Bible School admin & check-in",
      icons: { icon: DEFAULT_ICON },
    };
  }
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let branding;
  let theme: Theme = {};
  try {
    const settings = await getSettings();
    theme = churchTheme(settings.primaryColor);
    branding = {
      siteName: settings.siteName,
      logoUrl: settings.logoUrl,
      churchName: settings.churchName,
      churchAddress: settings.churchAddress,
      churchCity: settings.churchCity,
      churchState: settings.churchState,
      churchZip: settings.churchZip,
      churchPhone: settings.churchPhone,
      churchEmail: settings.churchEmail,
      churchWebsite: settings.churchWebsite,
      tagline: settings.tagline,
      welcomeMessage: settings.welcomeMessage,
      footerText: settings.footerText,
      facebookUrl: settings.facebookUrl,
      instagramUrl: settings.instagramUrl,
      youtubeUrl: settings.youtubeUrl,
      googleFormsEnabled: settings.googleFormsEnabled,
      googleFormsUrl: settings.googleFormsUrl,
    };
  } catch {
    branding = {
      siteName: "Steward VBS",
      logoUrl: null,
      churchName: null,
      churchAddress: null,
      churchCity: null,
      churchState: null,
      churchZip: null,
      churchPhone: null,
      churchEmail: null,
      churchWebsite: null,
      tagline: null,
      welcomeMessage: null,
      footerText: null,
      facebookUrl: null,
      instagramUrl: null,
      youtubeUrl: null,
      googleFormsEnabled: false,
      googleFormsUrl: null,
    };
  }

  return (
    <html lang="en" data-product="vbs" data-theme="light" style={theme as CSSProperties}>
      <body className="flex min-h-screen flex-col">
        <SessionProvider>
          <BrandingProvider settings={branding}>
            <Navigation />
            <main className="flex-1">
              <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                {children}
              </div>
            </main>
            <Footer />
          </BrandingProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
