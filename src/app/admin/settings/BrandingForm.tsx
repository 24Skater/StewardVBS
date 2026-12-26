"use client";

import { useState, type FormEvent } from "react";
import { Building2, FileEdit, Link2, Palette } from "lucide-react";
import { Alert, AlertDescription, Button } from "@steward-apps/ui";
import Section from "@/components/Section";
import { TextField, TextareaField } from "@/components/form-fields";
import { MAX_SITE_NAME_LENGTH } from "@/lib/constants";
import BrandingPreview from "./BrandingPreview";
import ColourField from "./ColourField";
import LogoField from "./LogoField";
import type { SaveResult } from "./actions";

export type Branding = Record<
  | "siteName" | "primaryColor" | "logoUrl" | "tagline" | "welcomeMessage" | "footerText"
  | "churchName" | "churchAddress" | "churchCity" | "churchState" | "churchZip"
  | "churchPhone" | "churchEmail" | "churchWebsite"
  | "facebookUrl" | "instagramUrl" | "youtubeUrl",
  string
>;

type Props = { saved: Branding; save: (form: FormData) => Promise<SaveResult> };

const FAILED = "Your changes were not saved. Check your connection and try again.";

function Result({ result }: { result: SaveResult | null }) {
  if (!result) return null;
  if ("saved" in result) {
    return (
      <Alert variant="success" showIcon>
        <AlertDescription>Settings saved. Every page now uses them.</AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="danger" showIcon>
      <AlertDescription>
        <ul>
          {result.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function ChurchFields({ saved }: { saved: Branding }) {
  return (
    <Section title="Church Information" icon={Building2}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField name="churchName" label="Church Name" defaultValue={saved.churchName} className="sm:col-span-2" />
        <TextField name="churchAddress" label="Street Address" defaultValue={saved.churchAddress} className="sm:col-span-2" />
        <TextField name="churchCity" label="City" defaultValue={saved.churchCity} />
        <div className="grid grid-cols-2 gap-4">
          <TextField name="churchState" label="State" defaultValue={saved.churchState} />
          <TextField name="churchZip" label="ZIP Code" defaultValue={saved.churchZip} />
        </div>
        <TextField name="churchPhone" label="Phone Number" type="tel" defaultValue={saved.churchPhone} />
        <TextField name="churchEmail" label="Email Address" type="email" defaultValue={saved.churchEmail} />
        <TextField
          name="churchWebsite"
          label="Website"
          type="url"
          placeholder="https://www.yourchurch.org"
          defaultValue={saved.churchWebsite}
          className="sm:col-span-2"
        />
      </div>
    </Section>
  );
}

function WordsAndLinks({ saved }: { saved: Branding }) {
  return (
    <>
      <Section title="Welcome and Footer" icon={FileEdit}>
        <div className="space-y-4">
          <TextareaField
            name="welcomeMessage"
            label="Welcome Message"
            rows={3}
            defaultValue={saved.welcomeMessage}
            helpText="Shown on the home and sign-in pages"
          />
          <TextareaField
            name="footerText"
            label="Footer Text"
            rows={2}
            defaultValue={saved.footerText}
            helpText="Replaces the copyright line at the bottom of each page"
          />
        </div>
      </Section>
      <Section title="Social Media" icon={Link2}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TextField name="facebookUrl" label="Facebook" type="url" placeholder="https://" defaultValue={saved.facebookUrl} />
          <TextField name="instagramUrl" label="Instagram" type="url" placeholder="https://" defaultValue={saved.instagramUrl} />
          <TextField name="youtubeUrl" label="YouTube" type="url" placeholder="https://" defaultValue={saved.youtubeUrl} />
        </div>
      </Section>
    </>
  );
}

export default function BrandingForm({ saved, save }: Props) {
  const [typed, setTyped] = useState(saved);
  // Kept apart from the saved logo, so a tab left open cannot undo another administrator's upload.
  const [newLogo, setNewLogo] = useState<string>();
  const [result, setResult] = useState<SaveResult | null>(null);
  const [saving, setSaving] = useState(false);

  const change = (part: Partial<Branding>) => {
    setTyped((current) => ({ ...current, ...part }));
    setResult(null);
  };

  const changeLogo = (logo: string) => {
    setNewLogo(logo);
    setResult(null);
  };

  const logoUrl = newLogo ?? saved.logoUrl;

  // Submitting through `action` alone would clear what was typed when the save is refused.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const outcome = await save(form);
      setResult(outcome);
      if ("saved" in outcome) setNewLogo(undefined);
    } catch {
      setResult({ errors: [FAILED] });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      action={save}
      onSubmit={handleSubmit}
      onChange={(event) => change(Object.fromEntries(new FormData(event.currentTarget)) as Partial<Branding>)}
      className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
    >
      <div className="min-w-0 space-y-6">
        <Section title="Look and Name" icon={Palette}>
          <div className="space-y-6">
            <TextField
              name="siteName"
              label="Site Name"
              required
              maxLength={MAX_SITE_NAME_LENGTH}
              defaultValue={saved.siteName}
              helpText="Shown in the top bar and the browser tab"
            />
            <TextField
              name="tagline"
              label="Tagline"
              defaultValue={saved.tagline}
              helpText="A short line under your name"
            />
            <ColourField value={typed.primaryColor} onChange={(primaryColor) => change({ primaryColor })} />
            <LogoField
              value={logoUrl}
              isChanged={newLogo !== undefined}
              onChange={changeLogo}
            />
          </div>
        </Section>
        <ChurchFields saved={saved} />
        <WordsAndLinks saved={saved} />
      </div>

      <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
        <BrandingPreview draft={{ ...typed, logoUrl }} />
        <div aria-live="polite">
          <Result result={result} />
        </div>
        <Button type="submit" loading={saving} className="min-h-11 w-full">
          Save Settings
        </Button>
      </div>
    </form>
  );
}
