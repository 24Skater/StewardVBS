"use client";

import { useRef } from "react";
import { Button } from "@steward-apps/ui";
import { TextField } from "@/components/form-fields";
import { VBS_COLOUR, parseColour } from "@/lib/brand-colour";

type Props = { value: string; onChange: (colour: string) => void };

export default function ColourField({ value, onChange }: Props) {
  const picker = useRef<HTMLInputElement>(null);

  const reset = () => {
    onChange("");
    // The button just pressed is about to go, and would take the keyboard's place with it.
    picker.current?.focus();
  };

  return (
    <div className="flex flex-wrap items-end gap-3">
      <input
        ref={picker}
        type="color"
        aria-label="Pick the church colour"
        value={(parseColour(value) ?? VBS_COLOUR).toLowerCase()}
        onChange={(event) => {
          // The form would read the text box before it has caught up, and put the old colour back.
          event.stopPropagation();
          onChange(event.target.value.toUpperCase());
        }}
        className="h-11 w-16 shrink-0 cursor-pointer rounded-md border border-border bg-surface p-1"
      />
      <TextField
        name="primaryColor"
        label="Church Colour"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="VBS gold"
        pattern="\s*#?[0-9A-Fa-f]{6}\s*"
        title="Six letters or numbers, like 1D4ED8. A # in front is fine."
        className="min-w-40 flex-1"
      />
      {value && (
        <Button type="button" variant="outline" className="min-h-11" onClick={reset}>
          Use VBS gold
        </Button>
      )}
      <p className="w-full text-sm text-muted">
        Used for buttons and badges. The words on them turn dark or light so they can always be read. Allergy and
        warning colours never change.
      </p>
    </div>
  );
}
