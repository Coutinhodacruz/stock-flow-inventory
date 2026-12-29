/**
 * Zero-dependency RFC 4180 CSV parser & serializer with Spreadsheet Formula
 * Injection protection (`=`, `+`, `-`, `@` prefix sanitization on string cells).
 */

export interface ParsedCsvRow {
  /** 1-based line number in the uploaded CSV (header is row 1) */
  rowNumber: number;
  values: Record<string, string>;
}

/**
 * Parses RFC 4180 CSV text (supporting quoted fields, embedded commas/newlines,
 * escaped `""` quotes, and CRLF/LF line endings) into header-keyed objects.
 */
export function parseCsvRecords(csvText: string): {
  headers: string[];
  rows: ParsedCsvRow[];
} {
  const normalized = csvText.replace(/^\uFEFF/, ""); // Strip UTF-8 BOM if exported by Excel
  const rawRows: Array<{ rowNumber: number; cells: string[] }> = [];

  let currentCell = "";
  let currentCells: string[] = [];
  let inQuotes = false;
  let lineNum = 1;
  let rowStartLine = 1;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") {
          lineNum++;
        }
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentCells.push(currentCell.trim());
      currentCell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && normalized[i + 1] === "\n") {
        i++;
      }
      currentCells.push(currentCell.trim());
      currentCell = "";

      const isCompletelyEmpty =
        currentCells.length === 1 && currentCells[0] === "";
      if (!isCompletelyEmpty) {
        rawRows.push({ rowNumber: rowStartLine, cells: currentCells });
      }
      currentCells = [];
      lineNum++;
      rowStartLine = lineNum;
    } else {
      currentCell += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Malformed CSV: unclosed double-quote");
  }

  if (currentCell.length > 0 || currentCells.length > 0) {
    currentCells.push(currentCell.trim());
    const isCompletelyEmpty =
      currentCells.length === 1 && currentCells[0] === "";
    if (!isCompletelyEmpty) {
      rawRows.push({ rowNumber: rowStartLine, cells: currentCells });
    }
  }

  if (rawRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = rawRows[0].cells.map((h) =>
    h.trim().toLowerCase().replace(/\s+/g, "_"),
  );

  const rows: ParsedCsvRow[] = rawRows.slice(1).map((raw) => {
    const values: Record<string, string> = {};
    for (let idx = 0; idx < headers.length; idx++) {
      const key = headers[idx];
      if (key) {
        values[key] = raw.cells[idx] ?? "";
      }
    }
    return { rowNumber: raw.rowNumber, values };
  });

  return { headers, rows };
}

/**
 * Neutralizes CSV Formula Injection (OWASP CSV Injection) on user-controlled strings
 * while keeping genuine numeric values (like `-5` quantityDelta) intact.
 */
function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  let str = value;
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function stringifyCsv(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const bodyLines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(","),
  );
  return [headerLine, ...bodyLines].join("\r\n") + "\r\n";
}
