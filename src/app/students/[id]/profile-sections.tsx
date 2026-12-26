import { GraduationCap, HeartPulse, MapPin, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, Badge } from "@steward-apps/ui";
import Section from "@/components/Section";
import { EmailLink, PersonAvatar, PhoneLink } from "@/components/person";
import type { emergencyContactsOf, parentsOf } from "@/lib/student-contacts";

const SESSIONS_SHOWN = 5;
const ITEM = "rounded-md border border-border bg-surface p-3";

export function Details({ rows }: { rows: Array<[label: string, value: string | null]> }) {
  return (
    <Section title="Basic Information">
      <dl className="grid gap-4 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-sm font-medium text-foreground">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

type Medical = { allergies: string | null; medicalNotes: string | null };

export function MedicalInformation({ allergies, medicalNotes }: Medical) {
  if (!allergies && !medicalNotes) return null;
  return (
    <Section title="Medical Information" icon={HeartPulse} tone="warning">
      <dl className="space-y-4">
        {allergies && <MedicalNote label="Allergies" text={allergies} />}
        {medicalNotes && <MedicalNote label="Medical Notes" text={medicalNotes} />}
      </dl>
    </Section>
  );
}

function MedicalNote({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <dt className="text-sm font-semibold text-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap wrap-anywhere text-foreground">{text}</dd>
    </div>
  );
}

export function EmergencyContacts({
  studentId,
  contacts,
}: {
  studentId: number;
  contacts: ReturnType<typeof emergencyContactsOf>;
}) {
  return (
    <Section
      title="Emergency Contacts"
      icon={ShieldAlert}
      tone="danger"
      manageHref={`/students/${studentId}/emergency`}
    >
      {!contacts.some((contact) => contact.phone) && (
        <p className="mb-3 text-sm font-medium text-foreground">
          {contacts.length === 0
            ? "No emergency contacts added. Please add at least one."
            : "No phone number to call. Please add one."}
        </p>
      )}
      {contacts.length > 0 && (
        <ol className="space-y-3">
          {contacts.map((contact, index) => (
            <li key={contact.id} className={ITEM}>
              <p className="font-medium text-foreground">
                {index + 1}. {contact.name}
                {contact.relationship && <span className="text-sm text-muted"> ({contact.relationship})</span>}
              </p>
              {contact.fromForm && <FromForm />}
              {contact.phone && <PhoneLink number={contact.phone} />}
              {contact.altPhone && <PhoneLink number={contact.altPhone} note="alternate" />}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

export function Parents({ studentId, parents }: { studentId: number; parents: ReturnType<typeof parentsOf> }) {
  return (
    <Section title="Parents/Guardians" manageHref={`/students/${studentId}/parents`}>
      {parents.length === 0 ? (
        <p className="text-sm text-muted">No parents/guardians added yet.</p>
      ) : (
        <ul className="space-y-3">
          {parents.map((parent) => (
            <li key={parent.id} className={ITEM}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">{parent.name}</span>
                {parent.relationship && <span className="text-sm text-muted">({parent.relationship})</span>}
                {parent.isPrimary && <Badge variant="outline">Primary</Badge>}
                {parent.canPickup && <Badge variant="success">Authorized for pickup</Badge>}
              </div>
              {parent.fromForm && <FromForm />}
              {parent.phone && <PhoneLink number={parent.phone} />}
              {parent.email && <EmailLink address={parent.email} />}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const FromForm = () => <p className="text-sm text-muted">From the student form</p>;

type Assignment = {
  id: string | number;
  role: string | null;
  teacher: { name: string; profileImage: string | null; profileImageUrl: string | null };
};

export function Teachers({ studentId, assignments }: { studentId: number; assignments: Assignment[] }) {
  return (
    <Section title="Assigned Teachers" icon={GraduationCap} manageHref={`/students/${studentId}/teachers`}>
      {assignments.length === 0 ? (
        <p className="text-sm text-muted">No teachers assigned yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {assignments.map(({ id, role, teacher }) => (
            <li key={id} className={`flex items-center gap-3 ${ITEM}`}>
              <PersonAvatar person={teacher} />
              <div>
                <p className="font-medium text-foreground">{teacher.name}</p>
                {role && <p className="text-sm text-muted">{role}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const day = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const time = (date: Date) =>
  new Date(date).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function AttendanceSummary({ records }: { records: Array<{ id: string | number; date: Date }> }) {
  return (
    <Section title="Attendance">
      <p className="text-sm text-muted">
        <span className="block text-h1 text-foreground">{records.length}</span>
        {records.length === 1 ? "day" : "days"} attended this event
      </p>
      {records.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-medium text-foreground">Recent Check-ins</h3>
          <ul className="mt-1 space-y-1 text-sm text-muted">
            {records.slice(0, 5).map((record) => (
              <li key={record.id}>
                {day(record.date)} at {time(record.date)}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

type Session = { id: string | number; title: string; start: Date; end: Date; location: string | null };

export function Schedule({ sessions }: { sessions: Session[] }) {
  return (
    <Section title="Schedule">
      {sessions.length === 0 && <p className="text-sm text-muted">No scheduled sessions</p>}
      <ul className="space-y-3">
        {sessions.slice(0, SESSIONS_SHOWN).map((session) => (
          <li key={session.id} className={`text-sm text-muted ${ITEM}`}>
            <p className="font-medium text-foreground">{session.title}</p>
            <p>{day(session.start)}</p>
            <p>
              {time(session.start)} – {time(session.end)}
            </p>
            {session.location && (
              <p className="flex items-center gap-1">
                <MapPin className="size-4" aria-hidden /> {session.location}
              </p>
            )}
          </li>
        ))}
      </ul>
      {sessions.length > SESSIONS_SHOWN && (
        <p className="mt-3 text-sm text-muted">+ {sessions.length - SESSIONS_SHOWN} more sessions</p>
      )}
    </Section>
  );
}

export function PaymentStatus({ paidAt }: { paidAt: Date | null }) {
  return (
    <Section title="Payment">
      <Alert role="status" variant={paidAt ? "success" : "danger"}>
        <AlertDescription>
          <span className="font-semibold">{paidAt ? "Paid" : "Unpaid"}</span>
          {paidAt && ` on ${new Date(paidAt).toLocaleDateString()}`}
        </AlertDescription>
      </Alert>
    </Section>
  );
}
