export type Field = { key: string; label: string; group: string };

export const FIELDS: Field[] = [
  { key: "name", label: "Name", group: "Basic" },
  { key: "category", label: "Category", group: "Basic" },
  { key: "size", label: "Shirt Size", group: "Basic" },
  { key: "grade", label: "Grade", group: "Basic" },
  { key: "dateOfBirth", label: "Date of Birth", group: "Basic" },
  { key: "age", label: "Age", group: "Basic" },
  { key: "parentName", label: "Parent Name", group: "Parent" },
  { key: "parentPhone", label: "Parent Phone", group: "Parent" },
  { key: "parentEmail", label: "Parent Email", group: "Parent" },
  { key: "emergencyContact", label: "Emergency Contact", group: "Emergency" },
  { key: "emergencyPhone", label: "Emergency Phone", group: "Emergency" },
  { key: "emergencyRelationship", label: "Emergency Relationship", group: "Emergency" },
  { key: "allergies", label: "Allergies", group: "Medical" },
  { key: "medicalNotes", label: "Medical Notes", group: "Medical" },
  { key: "paymentStatus", label: "Payment Status", group: "Status" },
  { key: "attendanceCount", label: "Attendance Count", group: "Status" },
  { key: "notes", label: "Notes", group: "Other" },
  { key: "createdAt", label: "Registration Date", group: "Other" },
];

export const USUAL_FIELDS = ["name", "category", "size"];

/** What to write in a cell, on the page and in the spreadsheet. */
export function wordsFor(key: string, value: unknown): string {
  if (value === null || value === undefined) return "";
  // A birthday is stored as midnight UTC, which is the day before in America.
  if (key === "dateOfBirth") return new Date(String(value)).toLocaleDateString("en-US", { timeZone: "UTC" });
  if (key === "createdAt") return new Date(String(value)).toLocaleDateString("en-US");
  if (key === "paymentStatus") return value === "paid" ? "Paid" : "Not paid";
  return String(value);
}
