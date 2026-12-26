import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@steward-apps/ui";

type Props = {
  title: string;
  description?: string;
  back?: { href: string; label: string };
  /** Buttons for the whole page. */
  children?: React.ReactNode;
};

export default function PageHeader({ title, description, back, children }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-h1 text-foreground wrap-anywhere">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        {children}
        {back && (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={back.href}>
              <ArrowLeft aria-hidden /> {back.label}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
