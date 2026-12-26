import { Download } from "lucide-react";
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@steward-apps/ui";
import { requireRole } from "@/lib/auth";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import StudentImportForm from "./StudentImportForm";

const COLUMNS = [
  ["name", "Yes", "Full name of the student"],
  ["category", "Yes", "Group/class the student belongs to"],
  ["size", "No", "Shirt size: YXS, YS, YM, YL, YXL, AS, AM, AL, AXL, A2XL — defaults to YM"],
  ["grade", "No", 'e.g., "3rd Grade", "Kindergarten"'],
  ["dateOfBirth", "No", "Format: YYYY-MM-DD (e.g., 2015-06-15)"],
  ["parentName", "No", "Parent or guardian name"],
  ["parentPhone", "No", "Parent phone number"],
  ["parentEmail", "No", "Parent email address"],
  ["emergencyContact", "No", "Emergency contact name"],
  ["emergencyPhone", "No", "Emergency contact phone"],
  ["emergencyRelationship", "No", 'e.g., "Aunt", "Grandparent"'],
  ["allergies", "No", "List any allergies"],
  ["medicalNotes", "No", "Medical conditions or special needs"],
  ["notes", "No", "General notes"],
];

export default async function ImportStudentsPage() {
  await requireRole("STAFF");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import Students"
        description="Upload a CSV file to add multiple students at once"
        back={{ href: "/students", label: "Back to Students" }}
      />

      <Section title="How to import students">
        <ol className="list-inside list-decimal space-y-1 text-sm text-foreground">
          <li>Download the CSV template below</li>
          <li>Fill in your student data (name and category are required)</li>
          <li>Upload the completed file and click Import</li>
        </ol>
        <Button asChild variant="outline" className="mt-4 min-h-11">
          <a href="/api/students/import/template" download>
            <Download aria-hidden /> Download CSV Template
          </a>
        </Button>
      </Section>

      <StudentImportForm />

      <Section title="CSV Column Reference">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Column</TableHead>
              <TableHead>Required</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {COLUMNS.map(([column, required, notes]) => (
              <TableRow key={column}>
                <TableCell className="py-2 font-mono text-xs">{column}</TableCell>
                <TableCell className={required === "Yes" ? "py-2 font-medium" : "py-2 text-muted"}>
                  {required === "Yes" ? "Required" : "Optional"}
                </TableCell>
                <TableCell className="min-w-48 py-2 text-muted">{notes}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}
