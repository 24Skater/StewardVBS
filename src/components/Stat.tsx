import Link from "next/link";
import { Card } from "@steward-apps/ui";

type Props = { label: string; value: string | number; hint?: React.ReactNode; href?: string };

/** One number with its name. Goes inside a <dl>. */
export default function Stat({ label, value, hint, href }: Props) {
  return (
    <Card className={`relative p-4 ${href ? "transition-shadow hover:shadow-md" : ""}`}>
      <dt className="text-sm text-muted wrap-anywhere">
        {/* The link covers the whole card, so there is only one thing to hear and to tap. */}
        {href ? (
          <Link href={href} className="text-link after:absolute after:inset-0 hover:underline">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className="text-2xl font-semibold text-foreground">{value}</dd>
      {hint && <dd className="mt-1 text-sm text-muted">{hint}</dd>}
    </Card>
  );
}
