"use client";

import { useState } from "react";
import { VBS_COLOUR, parseColour } from "@/lib/brand-colour";
import { TextField } from "./form-fields";

type Props = { name: string; label: string; defaultValue?: string };

export default function ColorPicker({ name, label, defaultValue = "" }: Props) {
  const [color, setColor] = useState(defaultValue);

  return (
    <div className="flex items-end gap-3">
      <input
        type="color"
        aria-label={`Pick the ${label.toLowerCase()}`}
        value={(parseColour(color) ?? VBS_COLOUR).toLowerCase()}
        onChange={(event) => setColor(event.target.value.toUpperCase())}
        className="h-11 w-16 shrink-0 cursor-pointer rounded-md border border-border bg-surface p-1"
      />
      <TextField
        name={name}
        label={label}
        value={color}
        onChange={(event) => setColor(event.target.value)}
        placeholder="None"
        pattern="#[0-9A-Fa-f]{6}"
        title="A # and six letters or numbers"
        className="min-w-0 flex-1"
      />
    </div>
  );
}
