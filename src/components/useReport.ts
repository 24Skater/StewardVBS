"use client";

import { useRef, useState } from "react";

const FAILED = "The report could not be made. Check your connection and try again.";

/** Asks one of the report routes, and says so when it fails. */
export function useReport<T>(path: string) {
  const [report, setReport] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  /** Also drops an answer still on its way, which would appear under filters it was not asked for. */
  function clear() {
    latest.current += 1;
    setReport(null);
    setLoading(false);
  }

  async function make(params: Record<string, string>) {
    clear();
    const asked = latest.current;
    const isWanted = () => asked === latest.current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${path}?${new URLSearchParams(params)}`);
      if (!response.ok) throw new Error(FAILED);
      const answer = await response.json();
      if (isWanted()) setReport(answer);
    } catch {
      if (isWanted()) setError(FAILED);
    } finally {
      if (isWanted()) setLoading(false);
    }
  }

  return { report, error, loading, make, clear };
}
