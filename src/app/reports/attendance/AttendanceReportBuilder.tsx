"use client";

import { useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import {
  Alert, AlertDescription, Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@steward-apps/ui";
import PrintButton from "@/components/PrintButton";
import Stat from "@/components/Stat";
import { SelectField, TextField } from "@/components/form-fields";
import { useReport } from "@/components/useReport";
import { downloadCsv } from "@/lib/csv";

type Child = { id: number; name: string; category: string; checkedIn: boolean; checkInTime?: string };
type Report = {
  students: Child[];
  summary: { total: number; checkedIn: number; notCheckedIn: number; percentage: number };
  date: string;
};
type Props = { eventId: number; eventYear: number; categories: string[]; days: string[]; today: string };

const SHOWN_DAYS = 5;
const SHOWN: Record<string, (child: Child) => boolean> = {
  all: () => true,
  present: ({ checkedIn }) => checkedIn,
  absent: ({ checkedIn }) => !checkedIn,
};

/** Without a time, the browser would read the day as midnight in London and show the one before. */
const dayName = (day: string) =>
  new Date(`${day}T00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const timeOf = ({ checkInTime }: Child) =>
  checkInTime ? new Date(checkInTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";

export default function AttendanceReportBuilder({ eventId, eventYear, categories, days, today }: Props) {
  const [day, setDay] = useState(days[0] ?? today);
  const [category, setCategory] = useState("");
  const [shown, setShown] = useState("all");
  const { report, error, loading, make, clear } = useReport<Report>("/api/reports/attendance");

  const children = report?.students.filter(SHOWN[shown]) ?? [];

  const chooseDay = (chosen: string) => {
    setDay(chosen);
    clear();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    make({ eventId: String(eventId), date: day, category });
  };

  const exportCsv = () =>
    downloadCsv(`attendance_${day}_${eventYear}.csv`, [
      ["Name", "Category", "Status", "Check-in Time"],
      ...children.map((child) => [child.name, child.category, child.checkedIn ? "Present" : "Absent", timeOf(child)]),
    ]);

  return (
    <div className="space-y-6">
      <Card className="p-4 sm:p-6 print:hidden">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextField
              name="date"
              label="Date"
              type="date"
              required
              value={day}
              onChange={(event) => chooseDay(event.target.value)}
            />
            <SelectField
              name="category"
              label="Category"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                clear();
              }}
            >
              <option value="">All categories</option>
              {categories.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </SelectField>
            <SelectField name="shown" label="Show" value={shown} onChange={(event) => setShown(event.target.value)}>
              <option value="all">Everybody</option>
              <option value="present">Present only</option>
              <option value="absent">Absent only</option>
            </SelectField>
          </div>
          {days.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Days with check-ins">
              {days.slice(0, SHOWN_DAYS).map((other) => (
                <Button
                  key={other}
                  type="button"
                  variant={other === day ? "secondary" : "outline"}
                  aria-pressed={other === day}
                  className="min-h-11"
                  onClick={() => chooseDay(other)}
                >
                  {dayName(other)}
                </Button>
              ))}
            </div>
          )}
          <Button type="submit" loading={loading} className="min-h-11">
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
              {dayName(report.date)}
              {category && `, ${category}`}
            </h2>
            <div className="flex gap-2 print:hidden">
              <Button type="button" className="min-h-11" onClick={exportCsv}>
                <Download aria-hidden /> Export CSV
              </Button>
              <PrintButton className="min-h-11" />
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
            <Stat label="Students" value={report.summary.total} />
            <Stat label="Present" value={report.summary.checkedIn} />
            <Stat label="Absent" value={report.summary.notCheckedIn} />
            <Stat label="Attendance Rate" value={`${report.summary.percentage}%`} />
          </dl>

          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden sm:table-cell print:table-cell">Category</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {children.map((child) => (
                  <TableRow key={child.id}>
                    <TableCell className="font-medium text-foreground wrap-anywhere">{child.name}</TableCell>
                    <TableCell className="hidden sm:table-cell print:table-cell">{child.category}</TableCell>
                    <TableCell>
                      <Badge variant={child.checkedIn ? "success" : "danger"}>
                        {child.checkedIn ? "Present" : "Absent"}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{timeOf(child)}</TableCell>
                  </TableRow>
                ))}
                {children.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-6 text-muted">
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
