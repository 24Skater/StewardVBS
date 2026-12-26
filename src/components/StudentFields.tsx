import { HeartPulse, ShieldAlert } from "lucide-react";
import type { Student } from "@prisma/client";
import Section from "./Section";
import { CheckboxField, SelectField, TextareaField, TextField } from "./form-fields";

const SHIRT_SIZES = ["YXS", "YS", "YM", "YL", "YXL", "AS", "AM", "AL", "AXL", "A2XL"];
const PHONE_EXAMPLE = "(555) 123-4567";

type Props = {
  /** The student being edited. Leave out for a new one. */
  student?: Student;
  categories: Array<{ name: string }>;
  /** Shown after the basic information. */
  children?: React.ReactNode;
};

/** Every field of the add and edit student forms. */
export default function StudentFields({ student, categories, children }: Props) {
  return (
    <>
      <BasicFields student={student} categories={categories} />
      {children}
      <Section title="Parent/Guardian Information">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="parentName" label="Parent/Guardian Name" defaultValue={student?.parentName ?? ""} />
          <TextField
            name="parentPhone"
            label="Phone Number"
            type="tel"
            placeholder={PHONE_EXAMPLE}
            defaultValue={student?.parentPhone ?? ""}
          />
          <TextField
            name="parentEmail"
            label="Email Address"
            type="email"
            defaultValue={student?.parentEmail ?? ""}
            className="sm:col-span-2"
          />
        </div>
      </Section>

      <Section title="Emergency Contact" icon={ShieldAlert} tone="danger">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField name="emergencyContact" label="Contact Name" defaultValue={student?.emergencyContact ?? ""} />
          <TextField
            name="emergencyPhone"
            label="Phone Number"
            type="tel"
            placeholder={PHONE_EXAMPLE}
            defaultValue={student?.emergencyPhone ?? ""}
          />
          <TextField
            name="emergencyRelationship"
            label="Relationship"
            placeholder="e.g., Aunt, Grandparent, Neighbor"
            defaultValue={student?.emergencyRelationship ?? ""}
          />
        </div>
      </Section>

      <MedicalFields student={student} />

      <Section title="Additional Notes">
        <TextareaField
          name="notes"
          label="Notes"
          rows={3}
          placeholder="Any other information about this student"
          defaultValue={student?.notes ?? ""}
        />
      </Section>
    </>
  );
}

function BasicFields({ student, categories }: Omit<Props, "children">) {
  return (
    <Section title="Basic Information">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="name"
          label="Full Name"
          required
          placeholder="Enter student's full name"
          defaultValue={student?.name}
          className="sm:col-span-2"
        />
        <SelectField name="category" label="Category/Group" required defaultValue={student?.category}>
          <option value="">Select a category</option>
          {withCurrent(categories.map((c) => c.name), student?.category).map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </SelectField>
        <SelectField name="size" label="Shirt Size" defaultValue={student?.size ?? "YM"}>
          {withCurrent(SHIRT_SIZES, student?.size).map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </SelectField>
        <TextField
          name="dateOfBirth"
          label="Date of Birth"
          type="date"
          defaultValue={student?.dateOfBirth?.toISOString().split("T")[0]}
        />
        <TextField
          name="grade"
          label="Grade/Year"
          placeholder="e.g., 3rd Grade, Kindergarten"
          defaultValue={student?.grade ?? ""}
        />
      </div>
    </Section>
  );
}

function MedicalFields({ student }: Pick<Props, "student">) {
  return (
    <Section title="Medical Information" icon={HeartPulse} tone="warning">
      <div className="grid gap-4">
        <TextareaField
          name="allergies"
          label="Allergies"
          rows={2}
          placeholder="List any food, environmental, or medication allergies"
          defaultValue={student?.allergies ?? ""}
        />
        <TextareaField
          name="medicalNotes"
          label="Medical Notes / Special Needs"
          rows={2}
          placeholder="Any medical conditions, medications, or special needs we should be aware of"
          defaultValue={student?.medicalNotes ?? ""}
        />
        <CheckboxField
          name="photoConsent"
          label="Photo consent granted: this student may be photographed during VBS activities."
          defaultChecked={student?.photoConsent}
        />
      </div>
    </Section>
  );
}

/** Without its own option, a saved value would be silently swapped for another one on save. */
function withCurrent(options: string[], current?: string): string[] {
  return !current || options.includes(current) ? options : [current, ...options];
}
