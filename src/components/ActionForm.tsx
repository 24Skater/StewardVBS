"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, Button } from "@steward-apps/ui";

type Props = {
  /** Returns the sentence to show when it refuses. */
  action: (form: FormData) => Promise<string | undefined>;
  submitLabel: string;
  /** Where to go after saving, and where Cancel goes. Leave out to stay here. */
  doneHref?: string;
  /** Empties the form after saving, ready for the next one. */
  clears?: boolean;
  children: React.ReactNode;
};

const FAILED = "Nothing was saved. Check your connection and try again.";

/** A form that says why a save was refused, and keeps what was typed. */
export default function ActionForm({ action, submitLabel, doneHref, clears, children }: Props) {
  const router = useRouter();
  const [refusal, setRefusal] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save(values: FormData, form?: HTMLFormElement) {
    setSaving(true);
    setSaved(false);
    try {
      const reason = await action(values);
      setRefusal(reason ?? "");
      if (reason) return;
      if (clears) form?.reset();
      if (doneHref) router.push(doneHref);
      else setSaved(true);
    } catch {
      setRefusal(FAILED);
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(new FormData(event.currentTarget), event.currentTarget);
  }

  return (
    // `action` is only for a form sent before this page is ready to handle it.
    <form action={(values) => save(values)} onSubmit={handleSubmit} className="space-y-6">
      {children}
      {refusal && (
        <Alert variant="danger" showIcon>
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={saving} className="min-h-11">
          {submitLabel}
        </Button>
        {doneHref ? (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={doneHref}>Cancel</Link>
          </Button>
        ) : (
          <p role="status" className="self-center text-sm text-muted">
            {saved && "Saved."}
          </p>
        )}
      </div>
    </form>
  );
}
