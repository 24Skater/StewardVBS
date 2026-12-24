"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import InviteResult, { type InviteOutcome } from "./InviteResult";

export default function InviteForm() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<InviteOutcome | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setSuccess(null);

    // React clears currentTarget after the first await.
    const form = e.currentTarget;
    const formData = new FormData(form);
    const data = {
      email: formData.get("email") as string,
      role: formData.get("role") as string,
    };

    try {
      const response = await fetch("/api/admin/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Failed to create invitation");
        return;
      }

      setSuccess({
        email: result.invitation.email,
        inviteUrl: result.invitation.inviteUrl,
        delivery: result.delivery,
      });

      // Reset form
      form.reset();

      // Refresh the page to show updated invitations list
      router.refresh();
    } catch {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded-md bg-red-50 p-4">
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}

      <InviteResult outcome={success} />

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-[var(--st-fg)]"
            >
              Email Address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              className="mt-1 block w-full rounded-md border border-[var(--st-border)] px-3 py-2 shadow-sm focus:border-[var(--st-primary)] focus:outline-none focus:ring-[var(--st-primary)]"
              placeholder="user@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="role"
              className="block text-sm font-medium text-[var(--st-fg)]"
            >
              Role
            </label>
            <select
              id="role"
              name="role"
              required
              defaultValue="STAFF"
              className="mt-1 block w-full rounded-md border border-[var(--st-border)] px-3 py-2 shadow-sm focus:border-[var(--st-primary)] focus:outline-none focus:ring-[var(--st-primary)]"
            >
              <option value="VIEWER">Viewer - Can only view data</option>
              <option value="STAFF">Staff - Can check in students</option>
              <option value="ADMIN">Admin - Full access</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="rounded-md bg-[var(--st-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--st-primary)]/90 focus:outline-none focus:ring-2 focus:ring-[var(--st-primary)] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? "Sending..." : "Send Invitation"}
        </button>
      </form>
    </div>
  );
}

