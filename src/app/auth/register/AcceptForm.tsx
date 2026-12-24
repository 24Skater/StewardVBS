"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@steward-apps/ui";

/** For somebody who already signs in here or at another church. */
export default function AcceptForm({ token }: { token: string }) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    const password = new FormData(e.currentTarget).get("password");

    try {
      const response = await fetch("/api/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (response.ok) router.push("/auth/signin?joined=true");
      else setError((await response.json()).error);
    } catch {
      setError("We could not reach the server. Try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div>
        <label htmlFor="existing-password" className="block text-sm font-medium text-[var(--st-fg)]">
          Your current password
        </label>
        <Input
          id="existing-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1"
        />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" className="w-full" disabled={isLoading}>
        {isLoading ? "Joining..." : "Join with this account"}
      </Button>
    </form>
  );
}
