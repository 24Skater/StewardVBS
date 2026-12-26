import type { CSSProperties } from "react";
import { Button, Card } from "@steward-apps/ui";
import { VBS_COLOUR, WHITE, contrast, parseColour, themeFor } from "@/lib/brand-colour";
import type { Branding } from "./BrandingForm";

/** Below this a button is hard to tell from the page behind it. */
const FAINT = 1.5;

/** The real button and the badge's header, in the colour being tried. */
export default function BrandingPreview({ draft }: { draft: Branding }) {
  const colour = parseColour(draft.primaryColor) ?? VBS_COLOUR;
  const siteName = draft.siteName || "Site name";

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-foreground">Preview</h2>
      <div
        data-testid="branding-preview"
        // A picture of the form, with a button that does nothing.
        aria-hidden
        style={themeFor(colour) as CSSProperties}
        className="overflow-hidden rounded-md border border-border bg-background"
      >
        <div className="flex items-center gap-3 border-b border-border bg-surface p-3">
          {draft.logoUrl && <img src={draft.logoUrl} alt="" className="h-9 w-auto max-w-24 object-contain" />}
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{siteName}</p>
            {draft.tagline && <p className="truncate text-xs text-muted">{draft.tagline}</p>}
          </div>
        </div>
        <div className="space-y-4 p-4">
          <p className="w-fit border-b-2 border-primary pb-1 text-sm font-medium text-foreground">Check-In</p>
          <Button type="button" tabIndex={-1} className="min-h-11">
            Check in
          </Button>
          <div className="rounded-md bg-primary px-3 py-2 text-center text-primary-foreground">
            {draft.churchName && <p className="text-sm wrap-anywhere">{draft.churchName}</p>}
            <p className="font-bold wrap-anywhere">{siteName}</p>
          </div>
        </div>
        <p className="border-t border-border bg-surface p-3 text-xs text-muted wrap-anywhere">
          {draft.footerText || `© ${draft.churchName || siteName}`}
        </p>
      </div>
      {contrast(colour, WHITE) < FAINT && (
        <p className="text-sm text-foreground">
          This colour is very pale. Buttons will be hard to see against the page.
        </p>
      )}
    </Card>
  );
}
