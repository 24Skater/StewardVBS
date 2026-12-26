import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { ValidationError } from "@/lib/errors";
import ConfirmButton from "@/components/ConfirmButton";
import { ShieldAlert } from "lucide-react";
import { emergencyContactsOf } from "@/lib/student-contacts";
import FormContactNotice from "@/components/FormContactNotice";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { PhoneLink } from "@/components/person";
import { SelectField, TextField } from "@/components/form-fields";
import { Alert, AlertDescription, Button } from "@steward-apps/ui";
import { requireOrgId } from "@/lib/org-resolve";
import { validateId } from "@/lib/resource-access";

async function addEmergencyContact(studentId: number, formData: FormData) {
  "use server";
  await requireRole("STAFF");
  studentId = validateId(studentId, "Student");

  const name = formData.get("name")?.toString().trim();
  const relationship = formData.get("relationship")?.toString().trim() || null;
  const phone = formData.get("phone")?.toString().trim();
  const altPhone = formData.get("altPhone")?.toString().trim() || null;
  const priorityInput = formData.get("priority")?.toString();
  const priority = priorityInput ? Number(priorityInput) : 1;

  if (!name) {
    throw new ValidationError("Name is required");
  }
  if (!phone) {
    throw new ValidationError("Phone number is required");
  }

  await prisma.studentEmergencyContact.create({
    data: {
      orgId: await requireOrgId(),
      studentId,
      name,
      relationship,
      phone,
      altPhone,
      priority,
    },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath(`/students/${studentId}/emergency`);
}

async function deleteEmergencyContact(contactId: number, studentId: number) {
  "use server";
  await requireRole("STAFF");
  contactId = validateId(contactId, "Contact");
  studentId = validateId(studentId, "Student");

  await prisma.studentEmergencyContact.delete({
    where: { id: contactId },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath(`/students/${studentId}/emergency`);
}

const RELATIONSHIPS = ["Aunt", "Uncle", "Grandparent", "Family Friend", "Neighbor", "Babysitter", "Other"];

type Props = { params: Promise<{ id: string }> };

export default async function EmergencyContactsPage({ params }: Props) {
  await requireRole("STAFF");

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (Number.isNaN(id)) return notFound();

  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      emergencyContacts: { orderBy: { priority: "asc" } },
    },
  });

  if (!student) return notFound();

  const [first] = emergencyContactsOf(student);
  const addContactAction = addEmergencyContact.bind(null, id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Emergency Contacts"
        description={`Manage emergency contacts for ${student.name}`}
        back={{ href: `/students/${id}`, label: "Back to Profile" }}
      />

      {first?.fromForm && <FormContactNotice studentId={id} contact={first} />}
      {!first?.phone && (
        <Alert variant="danger">
          <AlertDescription>
            {first
              ? `No phone number for ${first.name}! Please add an emergency contact who can be called.`
              : "No emergency contacts added! Please add at least one emergency contact for this student."}
          </AlertDescription>
        </Alert>
      )}

      {student.emergencyContacts.length > 0 && (
        <Section title="Current Emergency Contacts" icon={ShieldAlert} tone="danger">
          <ol className="space-y-3">
            {student.emergencyContacts.map((contact, index) => (
              <li
                key={contact.id}
                className="flex items-start justify-between gap-3 rounded-md border border-border bg-surface p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    {index + 1}. {contact.name}
                    {contact.relationship && (
                      <span className="text-sm text-muted"> ({contact.relationship})</span>
                    )}
                  </p>
                  <PhoneLink number={contact.phone} />
                  {contact.altPhone && <PhoneLink number={contact.altPhone} note="alternate" />}
                </div>
                <ConfirmButton
                  action={deleteEmergencyContact.bind(null, contact.id, id)}
                  confirmMessage={`Remove ${contact.name} as an emergency contact?`}
                >
                  Remove<span className="sr-only"> {contact.name}</span>
                </ConfirmButton>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section title="Add Emergency Contact">
        <form action={addContactAction} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField name="name" label="Contact Name" required />
            <SelectField name="relationship" label="Relationship">
              <option value="">Select...</option>
              {RELATIONSHIPS.map((relationship) => (
                <option key={relationship}>{relationship}</option>
              ))}
            </SelectField>
            <TextField name="phone" label="Phone Number" type="tel" required placeholder="(555) 123-4567" />
            <TextField name="altPhone" label="Alternate Phone" type="tel" placeholder="(555) 123-4567" />
            <SelectField name="priority" label="Priority" defaultValue="1">
              <option value="1">1 - Primary (call first)</option>
              <option value="2">2 - Secondary</option>
              <option value="3">3 - Tertiary</option>
            </SelectField>
          </div>
          <Button type="submit" className="min-h-11">Add Emergency Contact</Button>
        </form>
      </Section>
    </div>
  );
}
