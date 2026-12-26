import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@steward-apps/ui";

const TONES = {
  default: { card: "", icon: "text-muted" },
  warning: { card: "border-warning/40 bg-warning/10", icon: "text-warning" },
  danger: { card: "border-danger/40 bg-danger/10", icon: "text-danger" },
};

type Props = {
  title: string;
  icon?: LucideIcon;
  tone?: keyof typeof TONES;
  /** Where this information is edited. */
  manageHref?: string;
  children: React.ReactNode;
};

/** One titled block of a page. Tones are for medical and emergency information. */
export default function Section({ title, icon: Icon, tone = "default", manageHref, children }: Props) {
  return (
    <Card className={`p-4 sm:p-6 ${TONES[tone].card}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
          {Icon && <Icon className={`size-5 shrink-0 ${TONES[tone].icon}`} aria-hidden />}
          {title}
        </h2>
        {manageHref && (
          <Link
            href={manageHref}
            className="flex min-h-11 items-center px-2 text-sm font-medium text-link hover:underline"
          >
            Manage<span className="sr-only"> {title}</span>
          </Link>
        )}
      </div>
      {children}
    </Card>
  );
}
