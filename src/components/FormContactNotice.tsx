import Link from "next/link";
import { Alert, AlertDescription } from "@steward-apps/ui";

type Props = {
  studentId: number;
  contact: { name: string; phone: string | null };
};

/** Says that a contact comes from the student form, because Remove on the list cannot reach it. */
export default function FormContactNotice({ studentId, contact }: Props) {
  return (
    <Alert role="status" variant="info">
      <AlertDescription>
        {[contact.name, contact.phone].filter(Boolean).join(", ")} is on the student form, and shows on the profile
        until somebody is added here.{" "}
        <Link href={`/students/${studentId}/edit`} className="font-medium text-link underline">
          Edit the student form
        </Link>{" "}
        to change or remove them.
      </AlertDescription>
    </Alert>
  );
}
