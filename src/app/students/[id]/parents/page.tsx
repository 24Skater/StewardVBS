import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { ValidationError } from "@/lib/errors";
import ConfirmButton from "@/components/ConfirmButton";
import { parentsOf } from "@/lib/student-contacts";
import FormContactNotice from "@/components/FormContactNotice";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { EmailLink, PhoneLink } from "@/components/person";
import { CheckboxField, SelectField, TextField } from "@/components/form-fields";
import { Badge, Button } from "@steward-apps/ui";
import { requireOrgId } from "@/lib/org-resolve";
import { validateId } from "@/lib/resource-access";

async function addParent(studentId: number, formData: FormData) {
  "use server";
  await requireRole("STAFF");
  studentId = validateId(studentId, "Student");

  const name = formData.get("name")?.toString().trim();
  const relationship = formData.get("relationship")?.toString().trim() || null;
  const phone = formData.get("phone")?.toString().trim() || null;
  const email = formData.get("email")?.toString().trim() || null;
  const isPrimary = formData.get("isPrimary") === "on";
  const canPickup = formData.get("canPickup") === "on";

  if (!name) {
    throw new ValidationError("Name is required");
  }

  // If marking as primary, unset other primaries
  if (isPrimary) {
    await prisma.studentParent.updateMany({
      where: { studentId },
      data: { isPrimary: false },
    });
  }

  await prisma.studentParent.create({
    data: {
      orgId: await requireOrgId(),
      studentId,
      name,
      relationship,
      phone,
      email,
      isPrimary,
      canPickup,
    },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath(`/students/${studentId}/parents`);
}

async function deleteParent(parentId: number, studentId: number) {
  "use server";
  await requireRole("STAFF");
  parentId = validateId(parentId, "Parent");
  studentId = validateId(studentId, "Student");

  await prisma.studentParent.delete({
    where: { id: parentId },
  });

  revalidatePath(`/students/${studentId}`);
  revalidatePath(`/students/${studentId}/parents`);
}

const RELATIONSHIPS = ["Mother", "Father", "Stepmother", "Stepfather", "Guardian", "Grandparent", "Other"];

type Props = { params: Promise<{ id: string }> };

export default async function ParentsPage({ params }: Props) {
  await requireRole("STAFF");

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (Number.isNaN(id)) return notFound();

  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      parents: { orderBy: { isPrimary: "desc" } },
    },
  });

  if (!student) return notFound();

  const [first] = parentsOf(student);
  const addParentAction = addParent.bind(null, id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parents/Guardians"
        description={`Manage parents and guardians for ${student.name}`}
        back={{ href: `/students/${id}`, label: "Back to Profile" }}
      />

      {first?.fromForm && <FormContactNotice studentId={id} contact={first} />}

      {student.parents.length > 0 && (
        <Section title="Current Parents/Guardians">
          <ul className="divide-y divide-border">
            {student.parents.map((parent) => (
              <li key={parent.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{parent.name}</span>
                    {parent.isPrimary && <Badge variant="outline">Primary</Badge>}
                    {parent.canPickup && <Badge variant="success">Can Pickup</Badge>}
                  </div>
                  {parent.relationship && <p className="text-sm text-muted">{parent.relationship}</p>}
                  {parent.phone && <PhoneLink number={parent.phone} />}
                  {parent.email && <EmailLink address={parent.email} />}
                </div>
                <ConfirmButton
                  action={deleteParent.bind(null, parent.id, id)}
                  confirmMessage={`Remove ${parent.name} as a parent/guardian?`}
                >
                  Remove<span className="sr-only"> {parent.name}</span>
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Add Parent/Guardian">
        <form action={addParentAction} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField name="name" label="Name" required />
            <SelectField name="relationship" label="Relationship">
              <option value="">Select...</option>
              {RELATIONSHIPS.map((relationship) => (
                <option key={relationship}>{relationship}</option>
              ))}
            </SelectField>
            <TextField name="phone" label="Phone Number" type="tel" placeholder="(555) 123-4567" />
            <TextField name="email" label="Email" type="email" />
          </div>
          <div className="flex flex-wrap gap-x-6">
            <CheckboxField name="isPrimary" label="Primary contact" />
            <CheckboxField name="canPickup" label="Authorized for pickup" defaultChecked />
          </div>
          <Button type="submit" className="min-h-11">Add Parent/Guardian</Button>
        </form>
      </Section>
    </div>
  );
}
