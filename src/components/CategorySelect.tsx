import { getCategories } from "@/lib/categories";
import { SelectField } from "./form-fields";

export default async function CategorySelect({ eventId }: { eventId: number }) {
  const categories = await getCategories(eventId);

  return (
    <SelectField name="group" label="Group">
      <option value="">All</option>
      {categories.map(({ id, name }) => (
        <option key={id} value={name}>
          {name}
        </option>
      ))}
    </SelectField>
  );
}
