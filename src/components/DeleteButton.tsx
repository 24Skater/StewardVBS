"use client";

import { Button } from "@steward-apps/ui";

interface DeleteButtonProps {
  action: () => Promise<void>;
  confirmMessage: string;
  children: React.ReactNode;
}

export default function DeleteButton({ action, confirmMessage, children }: DeleteButtonProps) {
  const handleSubmit = (e: React.FormEvent) => {
    if (!confirm(confirmMessage)) {
      e.preventDefault();
    }
  };

  return (
    <form action={action} onSubmit={handleSubmit}>
      <Button type="submit" variant="destructive" className="min-h-11">
        {children}
      </Button>
    </form>
  );
}
