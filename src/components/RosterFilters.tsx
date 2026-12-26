"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@steward-apps/ui";
import { SelectField, TextField } from "./form-fields";

const TYPING_PAUSE_MS = 200;

type Filters = { q: string; category: string; size: string; date: string };

type Props = {
  /** The page these filters belong to. */
  path: "/checkin" | "/attendance" | "/students";
  categories: Array<{ name: string }>;
  /** Shirt sizes to offer. Leave out to hide that filter. */
  sizes?: string[];
  withDate?: boolean;
  autoFocus?: boolean;
};

/** Filters for a list of children. They live in the address, and the server does the filtering. */
export default function RosterFilters({ path, categories, sizes, withDate, autoFocus }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const sent = useRef<string[]>([]);
  const [filters, setFilters] = useState(() => filtersIn(params, withDate));

  useEffect(() => () => clearTimeout(timer.current), []);

  // An address these fields did not ask for, such as a menu link: show what it says.
  useEffect(() => {
    const ours = sent.current.indexOf(params.toString());
    sent.current = sent.current.slice(ours + 1);
    if (ours >= 0) return;
    clearTimeout(timer.current);
    setFilters(filtersIn(params, withDate));
  }, [params, withDate]);

  function change(next: Partial<Filters>, delay = 0) {
    const merged = { ...filters, ...next };
    setFilters(merged);
    clearTimeout(timer.current);
    // A new filter starts at the first page, so the page number is left out.
    const query = new URLSearchParams(Object.entries(merged).filter(([, value]) => value)).toString();
    timer.current = setTimeout(() => {
      if (query === params.toString()) return;
      sent.current = [...sent.current, query];
      router.replace(`${path}?${query}`);
    }, delay);
  }

  return (
    <div className="grid grid-cols-2 items-end gap-3 sm:flex">
      {withDate && (
        <TextField
          name="date"
          label="Date"
          type="date"
          value={filters.date}
          onChange={(e) => change({ date: e.target.value })}
          className="col-span-2"
        />
      )}
      <TextField
        name="q"
        label="Search name"
        type="search"
        placeholder="Type to search…"
        autoComplete="off"
        autoFocus={autoFocus}
        value={filters.q}
        onChange={(e) => change({ q: e.target.value }, TYPING_PAUSE_MS)}
        className="col-span-2 sm:flex-1"
      />
      <SelectField
        name="category"
        label="Category"
        value={filters.category}
        onChange={(e) => change({ category: e.target.value })}
        className="sm:w-44"
      >
        <option value="">All</option>
        {categories.map(({ name }) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </SelectField>
      {sizes && (
        <SelectField
          name="size"
          label="Shirt size"
          value={filters.size}
          onChange={(e) => change({ size: e.target.value })}
          className="sm:w-32"
        >
          <option value="">All</option>
          {sizes.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </SelectField>
      )}
      <Button variant="outline" className="min-h-11" onClick={() => change(filtersIn(new URLSearchParams(), withDate))}>
        Reset
      </Button>
    </div>
  );
}

function filtersIn(params: Pick<URLSearchParams, "get">, withDate = false): Filters {
  return {
    q: params.get("q") ?? "",
    category: params.get("category") ?? "",
    size: params.get("size") ?? "",
    date: withDate ? (params.get("date") ?? todayISO()) : "",
  };
}

function todayISO(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
