"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@steward-apps/ui";
import { isCurrent } from "./nav-links";

export default function AdminNav() {
  const pathname = usePathname();

  const links = [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/events", label: "Events" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/teachers", label: "Teachers" },
    { href: "/admin/categories", label: "Categories" },
    { href: "/admin/integrations/google-forms", label: "Google Forms" },
    { href: "/admin/settings", label: "Settings" },
  ];

  return (
    <nav aria-label="Admin" className="overflow-x-auto border-b border-border print:hidden">
      <div className="flex gap-2">
        {links.map(({ href, label }) => {
          // Every admin page starts with /admin, so the dashboard has to match exactly.
          const current = href === "/admin" ? pathname === href : isCurrent(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium",
                current
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted hover:text-foreground"
              )}
            >
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
