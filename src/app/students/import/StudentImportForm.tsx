"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { CheckCircle, ChevronRight, Upload } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from "@steward-apps/ui";

interface RowResult {
  row: number;
  name: string;
  status: "created" | "skipped" | "error";
  reason?: string;
}

interface ImportResult {
  created: number;
  skipped: number;
  errors: number;
  results: RowResult[];
}

export default function StudentImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFile(f: File) {
    if (!f.name.endsWith(".csv")) {
      setError("Please upload a .csv file");
      return;
    }
    setFile(f);
    setError(null);
    setResult(null);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    setLoading(true);
    setError(null);
    setResult(null);

    const body = new FormData();
    body.append("file", file);

    try {
      const res = await fetch("/api/students/import", { method: "POST", body });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Import failed");
        return;
      }

      setResult(data as ImportResult);
    } catch {
      setError("Network error — please try again");
    } finally {
      setLoading(false);
    }
  }

  function clear() {
    setFile(null);
    setResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <label
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border bg-surface p-8 text-center text-sm hover:border-primary focus-within:ring-2 focus-within:ring-ring",
            dragging && "border-primary bg-primary/10",
            file && "border-success bg-success/10"
          )}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv"
            className="sr-only"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
          {file ? (
            <>
              <CheckCircle className="size-8 text-success" aria-hidden />
              <span className="break-all font-medium text-foreground">{file.name}</span>
              <span className="text-muted">{(file.size / 1024).toFixed(1)} KB. Click to change</span>
            </>
          ) : (
            <>
              <Upload className="size-8 text-muted" aria-hidden />
              <span className="font-medium text-foreground">Drop your CSV file here or click to browse</span>
              <span className="text-muted">.csv files only</span>
            </>
          )}
        </label>

        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex gap-3">
          <Button type="submit" disabled={!file} loading={loading} className="min-h-11">
            {loading ? "Importing…" : "Import Students"}
          </Button>
          {file && (
            <Button variant="outline" type="button" onClick={clear} className="min-h-11">
              Clear
            </Button>
          )}
        </div>
      </form>

      {result && <ImportResults result={result} />}
    </div>
  );
}

const STATUS = {
  created: { label: "Created", variant: "success" },
  skipped: { label: "Skipped", variant: "warning" },
  error: { label: "Error", variant: "danger" },
} as const;

export function ImportResults({ result }: { result: ImportResult }) {
  return (
    <div className="space-y-4">
      <Alert role="status" variant={result.errors > 0 ? "warning" : "success"}>
        <AlertDescription>
          {result.created} created, {result.skipped} skipped (already exist), {result.errors} with errors
        </AlertDescription>
      </Alert>

      {result.created > 0 && (
        <Button asChild className="min-h-11">
          <Link href="/students">
            View Students <ChevronRight aria-hidden />
          </Link>
        </Button>
      )}

      {result.results.length > 0 && (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Row</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Note</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.results.map((r) => (
                <TableRow key={r.row}>
                  <TableCell className="text-muted">{r.row}</TableCell>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                  </TableCell>
                  <TableCell className="text-muted">{r.reason ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
