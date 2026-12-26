/**
 * A cell a spreadsheet would run as a formula. Names reach us from a public
 * form. A plain phone number like +1 555 0100 is left alone.
 */
const FORMULA = /^[=@\t\r]|^[+-](?![\d\s().-]*$)/;

function cell(value: unknown): string {
  const words = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA.test(words) ? `'${words}` : words;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export const toCsv = (rows: readonly unknown[][]): string => rows.map((row) => row.map(cell).join(",")).join("\n");

/** An address a link can download, for pages made on the server. */
export const csvAddress = (rows: readonly unknown[][]): string =>
  `data:text/csv;charset=utf-8,${encodeURIComponent(toCsv(rows))}`;

/** Browser only. */
export function downloadCsv(name: string, rows: readonly unknown[][]): void {
  const link = document.createElement("a");
  link.href = csvAddress(rows);
  link.download = name;
  link.click();
}
