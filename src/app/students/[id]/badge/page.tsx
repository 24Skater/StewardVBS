import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { ageOn } from "@/lib/date-utils";
import { emergencyContactsOf } from "@/lib/student-contacts";
import PageHeader from "@/components/PageHeader";
import PrintButton from "@/components/PrintButton";
import BadgeCard from "./BadgeCard";

type Props = { params: Promise<{ id: string }> };

/** More would push the badge past its 6 inches. */
const CONTACTS_ON_BADGE = 2;

const digits = (phone: string | null) => phone?.replace(/\D/g, "");

/** The page's own spacing would push a full badge on to a second sheet. */
const PRINT_STYLES = `
  @page { size: 4in 6in; margin: 0; }
  @media print { body { background: none !important; } main > div { padding: 0 !important; } }
`;

export default async function BadgePage({ params }: Props) {
  await requireRole("STAFF");

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (Number.isNaN(id)) return notFound();

  const [student, church] = await Promise.all([
    prisma.student.findUnique({
      where: { id },
      include: {
        events: { include: { event: true }, orderBy: { enrolledAt: "desc" }, take: 1 },
        emergencyContacts: { orderBy: { priority: "asc" } },
        parents: { where: { isPrimary: true }, take: 1 },
      },
    }),
    getSettings(),
  ]);
  if (!student) return notFound();

  const contacts = emergencyContactsOf(student);
  // A badge is read when somebody has to be called, so a number comes before anything else.
  // Only the primary parent: another may not be allowed to be called.
  const reachable = [...contacts, ...student.parents]
    .filter((contact) => contact.phone)
    .filter((contact, i, all) => all.findIndex((other) => digits(other.phone) === digits(contact.phone)) === i);

  return (
    <div className="space-y-6 print:space-y-0">
      <style>{PRINT_STYLES}</style>
      <div className="print:hidden">
        <PageHeader
          title="Print Badge"
          description="4 by 6 inches. Use card stock, and print in colour."
          back={{ href: `/students/${id}`, label: "Back to Profile" }}
        >
          <PrintButton label="Print Badge" className="min-h-11" />
        </PageHeader>
      </div>
      <BadgeCard
        student={student}
        age={student.dateOfBirth && ageOn(new Date(), student.dateOfBirth)}
        event={student.events[0]?.event ?? null}
        contacts={(reachable.length > 0 ? reachable : contacts).slice(0, CONTACTS_ON_BADGE)}
        church={church}
      />
    </div>
  );
}
