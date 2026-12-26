"use server";

import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit-log";
import { requireRole } from "@/lib/auth";
import { parseBranding } from "@/lib/branding-form";
import { updateSettings } from "@/lib/settings";

export type SaveResult = { saved: true } | { errors: string[] };

export async function saveBranding(form: FormData): Promise<SaveResult> {
  const session = await requireRole("ADMIN");

  const branding = parseBranding(form);
  if ("errors" in branding) return branding;

  await updateSettings(branding.data);

  const { siteName, churchName, primaryColor, logoUrl } = branding.data;
  await auditLog({
    userId: session.user.id,
    action: "SETTINGS_UPDATED",
    resourceType: "Settings",
    details: { siteName, churchName, primaryColor, logoChanged: logoUrl !== undefined },
  });

  // The name, logo and colour are on every page.
  revalidatePath("/", "layout");
  return { saved: true };
}
