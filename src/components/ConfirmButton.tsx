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
  className = "text-red-600 hover:text-red-900",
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
        <span role="alert" className="block whitespace-normal text-red-700">
          {refusal}
        </span>
      )}
    </form>
  );
}

