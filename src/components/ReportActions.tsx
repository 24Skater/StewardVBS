import { Download } from "lucide-react";
import { Button } from "@steward-apps/ui";
import { csvAddress } from "@/lib/csv";
import PrintButton from "./PrintButton";

/** Export and print, for a report made on the server. */
export default function ReportActions({ fileName, rows }: { fileName: string; rows: readonly unknown[][] }) {
  return (
    <>
      <Button asChild className="min-h-11">
        <a href={csvAddress(rows)} download={fileName}>
          <Download aria-hidden /> Export CSV
        </a>
      </Button>
      <PrintButton className="min-h-11" />
    </>
  );
}
