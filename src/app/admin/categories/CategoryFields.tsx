import ColorPicker from "@/components/ColorPicker";
import { SelectField, TextField, TextareaField } from "@/components/form-fields";
import type { StudentCategory } from "@/lib/categories";
import { MAX_CATEGORY_NAME_LENGTH, MAX_CATEGORY_ORDER, MAX_DESCRIPTION_LENGTH } from "@/lib/constants";

type Props = {
  category?: StudentCategory;
  events: Array<{ id: number; year: number; theme: string | null }>;
};

/** Every field of the add and edit category forms. */
export default function CategoryFields({ category, events }: Props) {
  return (
    <>
      <TextField
        name="name"
        label="Name"
        required
        maxLength={MAX_CATEGORY_NAME_LENGTH}
        placeholder="e.g., Preschool, Elementary, Teens"
        defaultValue={category?.name ?? ""}
      />
      <TextareaField
        name="description"
        label="Description"
        rows={3}
        maxLength={MAX_DESCRIPTION_LENGTH}
        defaultValue={category?.description ?? ""}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorPicker name="color" label="Color" defaultValue={category?.color ?? ""} />
        <TextField
          name="order"
          label="Display Order"
          type="number"
          min={0}
          max={MAX_CATEGORY_ORDER}
          defaultValue={category?.order ?? 0}
          helpText="Lower numbers appear first"
        />
      </div>
      <SelectField
        name="eventId"
        label="Event"
        defaultValue={category?.eventId ?? ""}
        helpText="A category for all events stays available every year"
      >
        <option value="">All events</option>
        {events.map(({ id, year, theme }) => (
          <option key={id} value={id}>
            {[year, theme].filter(Boolean).join(" • ")}
          </option>
        ))}
      </SelectField>
    </>
  );
}
