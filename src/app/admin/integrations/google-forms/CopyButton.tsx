"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@steward-apps/ui";

type Props = {
  text: string;
  label?: string;
  /** What is copied, when the label does not say. */
  what?: string;
};

const SHOWN_MS = 2000;

export default function CopyButton({ text, label = "Copy", what }: Props) {
  const [result, setResult] = useState("");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch {
      setResult("Not copied. Select it and copy it yourself.");
      return;
    }
    setTimeout(() => setResult(""), SHOWN_MS);
  };

  return (
    <Button type="button" variant="outline" className="min-h-11" onClick={handleCopy}>
      {result === "Copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{result || label}</span>
      {what && <span className="sr-only"> {what}</span>}
    </Button>
  );
}
