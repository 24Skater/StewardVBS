import type { Teacher } from "@prisma/client";
import { TextField, TextareaField } from "@/components/form-fields";

/** Every field of the add and edit teacher forms. */
export default function TeacherFields({ teacher }: { teacher?: Teacher }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField name="name" label="Name" required defaultValue={teacher?.name ?? ""} className="sm:col-span-2" />
      <TextField name="email" label="Email" type="email" defaultValue={teacher?.email ?? ""} />
      <TextField name="phone" label="Phone" type="tel" defaultValue={teacher?.phone ?? ""} />
      <TextareaField
        name="bio"
        label="Bio / Notes"
        rows={3}
        defaultValue={teacher?.bio ?? ""}
        className="sm:col-span-2"
      />
    </div>
  );
}
