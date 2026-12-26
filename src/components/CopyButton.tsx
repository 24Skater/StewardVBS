"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@steward-apps/ui";

type Props = {
  text: string;
  label?: string;
  /** What is copied, when the label does not say. */
  what?: string;
  /** Where the text is shown, so it can be selected when copying is not allowed. */
  source?: React.RefObject<HTMLInputElement | null>;
};

const SHOWN_MS = 2000;

export default function CopyButton({ text, label = "Copy", what, source }: Props) {
  const [result, setResult] = useState<"" | "copied" | "failed">("");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      // Browsers only allow copying on https or localhost.
      source?.current?.select();
      setResult("failed");
      return;
    }
    setTimeout(() => setResult(""), SHOWN_MS);
  };

  return (
    <div className="space-y-1">
      <Button type="button" variant="outline" className="min-h-11" onClick={handleCopy}>
        {result === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite">{result === "copied" ? "Copied" : label}</span>
        {what && <span className="sr-only"> {what}</span>}
      </Button>
      {result === "failed" && (
        <p role="alert" className="text-sm">
          Not copied. {source ? "It is selected: copy it yourself." : "Select it and copy it yourself."}
        </p>
      )}
    </div>
  );
}
