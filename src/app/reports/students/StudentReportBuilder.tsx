"use client";

import { useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import {
  Alert, AlertDescription, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@steward-apps/ui";
import PrintButton from "@/components/PrintButton";
import { SelectField } from "@/components/form-fields";
import { useReport } from "@/components/useReport";
import { downloadCsv } from "@/lib/csv";
import { FIELDS, USUAL_FIELDS, wordsFor } from "./fields";

type Report = { students: Record<string, unknown>[]; filters: { category?: string; teacher?: string } };
type Props = {
  eventId: number;
  eventYear: number;
  categories: string[];
  teachers: { id: number; name: string }[];
};

const GROUPS = [...new Set(FIELDS.map(({ group }) => group))];

export default function StudentReportBuilder({ eventId, eventYear, categories, teachers }: Props) {
  const [chosen, setChosen] = useState(USUAL_FIELDS);
  const { report, error, loading, make, clear } = useReport<Report>("/api/reports/students");

  // In the order they are listed, however they were ticked.
  const columns = FIELDS.filter(({ key }) => chosen.includes(key));
  const choose = (keys: string[]) => {
    setChosen(keys);
    clear();
  };
  const toggle = (key: string) =>
    choose(chosen.includes(key) ? chosen.filter((other) => other !== key) : [...chosen, key]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    make({
      eventId: String(eventId),
      fields: columns.map(({ key }) => key).join(","),
      category: String(form.get("category")),
      teacherId: String(form.get("teacher")),
    });
  };

  const exportCsv = () =>
    downloadCsv(`students_${eventYear}.csv`, [
      columns.map(({ label }) => label),
      ...(report?.students ?? []).map((student) => columns.map(({ key }) => wordsFor(key, student[key]))),
    ]);

  const filters = report && [report.filters.category, report.filters.teacher].filter(Boolean).join(", ");

  return (
    <div className="space-y-6">
      <Card className="p-4 sm:p-6 print:hidden">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField name="category" label="Category" onChange={clear}>
              <option value="">All categories</option>
              {categories.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </SelectField>
            <SelectField name="teacher" label="Teacher" onChange={clear}>
              <option value="">All teachers</option>
              {teachers.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-lg font-semibold text-foreground">Details to Include</h2>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => choose(FIELDS.map(({ key }) => key))}>
                Select All
              </Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => choose(USUAL_FIELDS)}>
                Reset
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              {GROUPS.map((group) => (
                <fieldset key={group}>
                  <legend className="text-sm font-medium text-muted">{group}</legend>
                  {FIELDS.filter((field) => field.group === group).map(({ key, label }) => (
                    <label key={key} className="flex min-h-11 items-center gap-3 text-sm text-foreground">
                      <input
                        type="checkbox"
                        checked={chosen.includes(key)}
                        onChange={() => toggle(key)}
                        className="size-5 shrink-0 accent-primary"
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
          </div>

          <Button type="submit" loading={loading} disabled={columns.length === 0} className="min-h-11">
            Generate Report
          </Button>
        </form>
      </Card>

      {error && (
        <Alert variant="danger" showIcon>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {report && (
        <section aria-label="Report" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-foreground">
              {report.students.length} students{filters && `: ${filters}`}
            </h2>
            <div className="flex gap-2 print:hidden">
              <Button type="button" className="min-h-11" onClick={exportCsv}>
                <Download aria-hidden /> Export CSV
              </Button>
              <PrintButton className="min-h-11" />
            </div>
          </div>
          <Card className="overflow-hidden">
            {/* Paper cannot scroll, so every column has to fit across it. */}
            <Table className="print:text-xs print:[&_:is(td,th)]:px-1 print:[&_:is(td,th)]:whitespace-normal print:[&_:is(td,th)]:wrap-anywhere">
              <TableHeader>
                <TableRow>
                  {columns.map(({ key, label }) => (
                    <TableHead key={key}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.students.map((student, index) => (
                  <TableRow key={index}>
                    {columns.map(({ key }) => (
                      <TableCell key={key}>{wordsFor(key, student[key])}</TableCell>
                    ))}
                  </TableRow>
                ))}
                {report.students.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="py-6 text-muted">
                      No students found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </section>
      )}
    </div>
  );
}
