"use client";

import { useState } from "react";

interface ConfirmButtonProps {
  /** A returned sentence says why nothing happened, and is shown. */
  action: () => Promise<void | string>;
  confirmMessage: string;
  children: React.ReactNode;
  className?: string;
}

export default function ConfirmButton({
  action,
  confirmMessage,
  children,
  className = "inline-flex min-h-11 items-center px-2 text-sm font-medium text-danger hover:underline",
}: ConfirmButtonProps) {
  const [refusal, setRefusal] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    if (!confirm(confirmMessage)) {
      e.preventDefault();
    }
  };

  return (
    <form
      action={async () => setRefusal((await action()) || "")}
      onSubmit={handleSubmit}
      className="inline"
    >
      <button type="submit" className={className}>
        {children}
      </button>
      {refusal && (
        <span role="alert" className="block whitespace-normal text-danger">
          {refusal}
        </span>
      )}
    </form>
  );
}
