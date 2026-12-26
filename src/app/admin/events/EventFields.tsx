import type { Event } from "@prisma/client";
import { CheckboxField, TextField } from "@/components/form-fields";
import { MAX_THEME_LENGTH, MAX_YEAR, MIN_YEAR } from "@/lib/constants";

const dayOf = (date?: Date | null) => date?.toISOString().split("T")[0] ?? "";

/** Every field of the add and edit event forms. */
export default function EventFields({ event }: { event?: Event }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="year"
          label="Year"
          type="number"
          required
          min={MIN_YEAR}
          max={MAX_YEAR}
          defaultValue={event?.year ?? new Date().getFullYear()}
        />
        <TextField
          name="theme"
          label="Theme"
          maxLength={MAX_THEME_LENGTH}
          placeholder="e.g., True North, Adventure Island"
          defaultValue={event?.theme ?? ""}
        />
        <TextField name="startDate" label="Start Date" type="date" defaultValue={dayOf(event?.startDate)} />
        <TextField name="endDate" label="End Date" type="date" defaultValue={dayOf(event?.endDate)} />
      </div>
      <CheckboxField
        name="setActive"
        label="Active event. Any other active event is switched off."
        defaultChecked={event?.isActive}
      />
    </>
  );
}
