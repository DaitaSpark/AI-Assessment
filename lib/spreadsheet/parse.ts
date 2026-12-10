import * as XLSX from "xlsx";
import Papa from "papaparse";

export type ParsedSheet = {
  headers: string[];
  rows: Record<string, string>[];
};

export const MAX_SPREADSHEET_BYTES = 10 * 1024 * 1024;
export const MAX_SPREADSHEET_ROWS = 50_000;

function dedupeHeaders(raw: unknown[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    let name = String(h ?? "").trim() || `Column ${i + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    if (count > 0) name = `${name} (${count + 1})`;
    return name;
  });
}

function toRecords(matrix: unknown[][]): ParsedSheet {
  // first non-empty row = headers
  const firstIdx = matrix.findIndex((r) => r.some((c) => String(c ?? "").trim() !== ""));
  if (firstIdx < 0) return { headers: [], rows: [] };
  const headers = dedupeHeaders(matrix[firstIdx]);
  const rows: Record<string, string>[] = [];
  for (const r of matrix.slice(firstIdx + 1)) {
    if (!r.some((c) => String(c ?? "").trim() !== "")) continue;
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => {
      const v = r[i];
      rec[h] = v == null ? "" : String(v).trim();
    });
    rows.push(rec);
    if (rows.length > MAX_SPREADSHEET_ROWS) {
      throw new Error(`Spreadsheet has more than ${MAX_SPREADSHEET_ROWS.toLocaleString()} rows.`);
    }
  }
  return { headers, rows };
}

/** Parse CSV / TSV / XLSX / XLS bytes into header-keyed string records (first sheet). */
export function parseSpreadsheet(fileName: string, bytes: ArrayBuffer | Uint8Array): ParsedSheet {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (buf.byteLength > MAX_SPREADSHEET_BYTES) throw new Error("File is larger than 10 MB.");
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt")) {
    const text = new TextDecoder("utf-8").decode(buf).replace(/^﻿/, "");
    const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    if (result.errors.length && result.data.length === 0) {
      throw new Error(`Could not read CSV: ${result.errors[0].message}`);
    }
    return toRecords(result.data);
  }

  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const wb = XLSX.read(buf, { type: "array", cellDates: true, dense: true });
    const sheetName = wb.SheetNames[0];
    if (!sheetName) return { headers: [], rows: [] };
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
      header: 1,
      raw: false,
      defval: "",
      blankrows: false,
    });
    return toRecords(matrix);
  }

  throw new Error("Unsupported file type. Upload a .csv, .xlsx or .xls file.");
}

/** Best-effort automatic column mapping by header name. */
export function guessMapping<K extends string>(
  headers: string[],
  candidates: Record<K, RegExp>,
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  const used = new Set<string>();
  for (const key of Object.keys(candidates) as K[]) {
    const match = headers.find((h) => !used.has(h) && candidates[key].test(h));
    if (match) {
      out[key] = match;
      used.add(match);
    }
  }
  return out;
}
