import { Phone, ShieldAlert, TriangleAlert } from "lucide-react";

type Props = {
  student: {
    name: string;
    category: string;
    size: string;
    grade: string | null;
    profileImage: string | null;
    profileImageUrl: string | null;
    allergies: string | null;
    medicalNotes: string | null;
  };
  age: number | null;
  event: { year: number; theme: string | null } | null;
  contacts: { id: string | number; name: string; relationship: string | null; phone: string | null }[];
  church: { siteName: string; churchName: string | null; logoUrl: string | null };
};

const BLOCK = "border-t border-border px-5 py-2";
const HEADING = "flex items-center gap-1.5 text-xs font-bold uppercase";

function Fact({ label, value, wide }: { label: string; value: string | number; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? "flex-[2]" : "flex-1"}`}>
      <dt className="text-xs uppercase text-muted">{label}</dt>
      <dd className="font-bold wrap-anywhere">{value}</dd>
    </div>
  );
}

function Medical({ allergies, medicalNotes }: Pick<Props["student"], "allergies" | "medicalNotes">) {
  if (!allergies && !medicalNotes) return null;
  return (
    <div className={`${BLOCK} bg-warning/10 text-sm`}>
      <p className={HEADING}>
        <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden /> Medical alert
      </p>
      {allergies && <p className="font-semibold wrap-anywhere">Allergies: {allergies}</p>}
      {medicalNotes && <p className="wrap-anywhere">Notes: {medicalNotes}</p>}
    </div>
  );
}

function Emergency({ contacts }: Pick<Props, "contacts">) {
  return (
    <div className={`${BLOCK} bg-danger/10 pb-5 text-sm`}>
      <p className={HEADING}>
        <ShieldAlert className="size-4 shrink-0 text-danger" aria-hidden /> Emergency contact
      </p>
      {contacts.length === 0 && <p>No emergency contact listed. Ask the church office.</p>}
      {contacts.map(({ id, name, relationship, phone }) => (
        <div key={id} className="mt-1 flex flex-wrap items-center justify-between gap-x-3 break-inside-avoid">
          <p className="min-w-0 wrap-anywhere">
            {name}
            {relationship && ` (${relationship})`}
          </p>
          <p className="flex items-center gap-1.5 text-base font-bold">
            <Phone className="size-4 shrink-0" aria-hidden /> {phone || "No phone number"}
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * One 4 by 6 inch badge. Browsers leave background colours off paper unless
 * asked, which would print a light heading on white. Nothing is cut short: a
 * long medical note runs on to a second page, but never splits a contact from
 * their number.
 */
export default function BadgeCard({ student, age, event, contacts, church }: Props) {
  const photo = student.profileImage || student.profileImageUrl;

  return (
    <article
      id="badge"
      aria-label={`Badge for ${student.name}`}
      className="mx-auto w-full max-w-[4in] overflow-hidden rounded-lg border border-border bg-surface text-foreground [print-color-adjust:exact] print:w-[4in] print:rounded-none print:border-0"
    >
      <header className="flex items-center justify-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
        {church.logoUrl && (
          <span className="flex h-14 max-w-28 shrink-0 items-center rounded-md bg-surface p-1.5">
            <img src={church.logoUrl} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        )}
        <div className="min-w-0 text-center">
          {church.churchName && <p className="text-sm wrap-anywhere">{church.churchName}</p>}
          <p className="text-lg font-bold leading-tight wrap-anywhere">{church.siteName}</p>
          {event && (
            <p className="text-sm wrap-anywhere">
              {event.year}
              {event.theme && ` • ${event.theme}`}
            </p>
          )}
        </div>
      </header>

      <div className="flex items-center justify-center gap-4 px-5 py-3">
        {photo && <img src={photo} alt="" className="size-20 shrink-0 rounded-full object-cover" />}
        <h2 className={`min-w-0 font-bold leading-tight wrap-anywhere ${photo ? "text-2xl" : "text-center text-3xl"}`}>
          {student.name}
        </h2>
      </div>

      <dl className={`${BLOCK} flex gap-3 text-center`}>
        <Fact wide label="Group" value={student.category} />
        <Fact label="Shirt" value={student.size} />
        {student.grade && <Fact label="Grade" value={student.grade} />}
        {age !== null && <Fact label="Age" value={age} />}
      </dl>

      <Medical allergies={student.allergies} medicalNotes={student.medicalNotes} />
      <Emergency contacts={contacts} />
    </article>
  );
}
