"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Image as ImageIcon } from "lucide-react";
import { Button } from "@steward-apps/ui";
import { shrinkLogo } from "@/lib/logo";

type Props = {
  value: string;
  /** An unchanged logo is not sent again. */
  isChanged: boolean;
  onChange: (logo: string) => void;
};

export default function LogoField({ value, isChanged, onChange }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    // The form's own change handler reads text fields, and this is not one.
    event.stopPropagation();
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError(null);
    setWorking(true);
    try {
      onChange(await shrinkLogo(file));
    } catch {
      setError("That file could not be used. Try a PNG or JPG.");
    } finally {
      setWorking(false);
      input.value = "";
    }
  }

  const remove = () => {
    onChange("");
    // The button just pressed is about to go, and would take the keyboard's place with it.
    uploadButton.current?.focus();
  };

  return (
    <div role="group" aria-labelledby="logo-label">
      <p id="logo-label" className="text-sm font-medium text-foreground">
        Logo
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <span className="flex h-16 min-w-16 max-w-48 items-center justify-center rounded-md border border-border bg-surface p-2">
          {value ? (
            <img src={value} alt="Your logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <ImageIcon className="size-8 text-muted" aria-hidden />
          )}
        </span>
        <Button
          ref={uploadButton}
          type="button"
          variant="outline"
          className="min-h-11"
          loading={working}
          onClick={() => picker.current?.click()}
        >
          {value ? "Change Logo" : "Upload a Logo"}
        </Button>
        {value && (
          <Button type="button" variant="outline" className="min-h-11 text-danger" onClick={remove}>
            Remove Logo
          </Button>
        )}
      </div>
      <p className="mt-2 text-sm text-muted">Also the small icon in the browser tab. PNG, JPG, WebP or SVG.</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <input ref={picker} type="file" accept="image/*" onChange={handleFile} className="hidden" aria-label="Logo file" />
      {isChanged && <input type="hidden" name="logoUrl" value={value} />}
    </div>
  );
}
