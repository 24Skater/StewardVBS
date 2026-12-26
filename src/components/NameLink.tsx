import Link from "next/link";

type Props = { student: { id: number; name: string; category: string; size: string } };

/** A student's name in a table. On phones it carries the columns there is no room for. */
export default function NameLink({ student }: Props) {
  return (
    <Link
      href={`/students/${student.id}`}
      className="flex min-h-11 flex-col justify-center font-medium text-link wrap-anywhere hover:underline"
    >
      {student.name}
      <span className="font-normal text-muted sm:hidden">
        {student.category} • {student.size}
      </span>
    </Link>
  );
}
