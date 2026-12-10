"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { selectClass } from "@/components/forms";
import { Segmented } from "@/components/org/person-form";
import { importRoster } from "@/app/org/actions";
import { guessMapping, parseSpreadsheet, type ParsedSheet } from "@/lib/spreadsheet/parse";
import {
  ROLE_LEVEL_LABELS,
  ROLE_LEVELS,
  ROSTER_FIELDS,
  ROSTER_GUESS,
  rosterRowToPerson,
  type RoleLevel,
  type RosterField,
  type RosterMapping,
} from "@/lib/roster/schema";

const TEMPLATE_CSV =
  "Full name,Title,Email,Role level,Location,Corporate or field,Can view report\n" +
  "Tom Stevens,VP Operations,tom.stevens@example.com,Senior leader,Corporate HQ,Corporate,yes\n" +
  "Maria Lopez,General Manager,maria.lopez@example.com,Manager,Holiday Inn Express Austin,Field,no\n";

export function RosterUpload() {
  const router = useRouter();
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [mapping, setMapping] = useState<RosterMapping>({});
  const [defaultRole, setDefaultRole] = useState<RoleLevel | "">("");
  const [defaultWorkplace, setDefaultWorkplace] = useState<"" | "field" | "corporate">("");
  const [onDuplicate, setOnDuplicate] = useState<"skip" | "update">("skip");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    setError(null);
    setSheet(null);
    if (!file) return;
    try {
      const parsed = parseSpreadsheet(file.name, await file.arrayBuffer());
      if (!parsed.rows.length) throw new Error("No rows found in the first sheet.");
      if (parsed.rows.length > 5000) throw new Error("Rosters are limited to 5,000 people per upload.");
      setFileName(file.name);
      setSheet(parsed);
      setMapping(guessMapping(parsed.headers, ROSTER_GUESS));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const results = useMemo(() => {
    if (!sheet) return [];
    const defaults = {
      roleLevel: defaultRole || undefined,
      isField: defaultWorkplace ? defaultWorkplace === "field" : undefined,
    };
    return sheet.rows.map((r, i) => rosterRowToPerson(r, mapping, i + 2, defaults));
  }, [sheet, mapping, defaultRole, defaultWorkplace]);

  const valid = results.filter((r) => r.ok);
  const invalid = results.filter((r) => !r.ok);
  const fileDupes = useMemo(() => {
    const seen = new Set<string>();
    let n = 0;
    for (const r of results) {
      if (!r.ok) continue;
      if (seen.has(r.person.email)) n++;
      seen.add(r.person.email);
    }
    return n;
  }, [results]);

  const missingRequired = (["email", "title"] as RosterField[]).filter((f) => !mapping[f]);
  if (!mapping.fullName && !(mapping.firstName && mapping.lastName)) missingRequired.unshift("fullName");

  function onImport() {
    startTransition(async () => {
      const r = await importRoster({ people: valid.map((v) => (v.ok ? v.person : null)).filter(Boolean) as unknown[], onDuplicate });
      if (r.error) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success(r.message);
      router.push("/org/roster");
    });
  }

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-lg">1. Choose a file</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <label htmlFor="roster-file" className="text-sm font-medium">
            Roster spreadsheet (.csv, .xlsx, .xls)
          </label>
          <input
            id="roster-file"
            type="file"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={(e) => onFile(e.target.files?.[0])}
            className="text-sm file:mr-3 file:h-10 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:font-semibold file:text-white"
          />
          <p className="text-sm text-muted-foreground">
            Need a starting point?{" "}
            <a
              className="font-semibold text-primary underline-offset-4 hover:underline"
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE_CSV)}`}
              download="roster-template.csv"
            >
              Download the template
            </a>
            .
          </p>
          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      {sheet && (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-lg">2. Match your columns</CardTitle>
            <p className="text-sm text-muted-foreground">
              {fileName}: {sheet.rows.length} rows, {sheet.headers.length} columns.
            </p>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(ROSTER_FIELDS) as RosterField[]).map((f) => (
                <div key={f} className="grid gap-1.5">
                  <label htmlFor={`map-${f}`} className="text-sm font-medium">
                    {ROSTER_FIELDS[f].label}
                    {ROSTER_FIELDS[f].required && <span className="text-destructive"> *</span>}
                  </label>
                  <select
                    id={`map-${f}`}
                    className={selectClass}
                    value={mapping[f] ?? ""}
                    onChange={(e) => setMapping((m) => ({ ...m, [f]: e.target.value || undefined }))}
                  >
                    <option value="">— Not in file —</option>
                    {sheet.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            {missingRequired.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Match a column for: {missingRequired.map((f) => ROSTER_FIELDS[f].label).join(", ")}.
              </p>
            )}
            <div className="grid gap-4 lg:grid-cols-2">
              <Segmented
                name="defaultRole"
                label="Role level when the file doesn't say"
                value={defaultRole}
                onChange={(v) => setDefaultRole(v as RoleLevel)}
                options={ROLE_LEVELS.map((r) => ({ value: r, label: ROLE_LEVEL_LABELS[r] }))}
              />
              <Segmented
                name="defaultWorkplace"
                label="Corporate or field when the file doesn't say"
                value={defaultWorkplace}
                onChange={(v) => setDefaultWorkplace(v as "field" | "corporate")}
                options={[
                  { value: "corporate", label: "Corporate" },
                  { value: "field", label: "Field / property" },
                ]}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {sheet && missingRequired.length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-lg">3. Check and import</CardTitle>
            <p className="text-sm text-muted-foreground" role="status">
              {valid.length} ready to import · {invalid.length} with problems
              {fileDupes > 0 && ` · ${fileDupes} repeated emails in the file (the last one wins)`}
            </p>
          </CardHeader>
          <CardContent className="grid gap-4">
            {invalid.length > 0 && (
              <div className="grid gap-2">
                <h3 className="text-sm font-bold">Rows that will be skipped</h3>
                <ul className="max-h-64 overflow-y-auto rounded-xl border text-sm">
                  {invalid.slice(0, 200).map((r) =>
                    r.ok ? null : (
                      <li key={r.row} className="border-b px-3 py-2 last:border-0">
                        <span className="font-semibold">Row {r.row}:</span> {r.errors.join("; ")}
                      </li>
                    ),
                  )}
                </ul>
              </div>
            )}
            {valid.length > 0 && (
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-sm">
                  <caption className="sr-only">Preview of the first rows to import</caption>
                  <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Title</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Role level</th>
                      <th className="px-3 py-2">Location</th>
                      <th className="px-3 py-2">Corp / field</th>
                      <th className="px-3 py-2">Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valid.slice(0, 8).map((r) =>
                      r.ok ? (
                        <tr key={r.row} className="border-t">
                          <td className="px-3 py-2">{r.person.fullName}</td>
                          <td className="px-3 py-2">{r.person.title}</td>
                          <td className="px-3 py-2">{r.person.email}</td>
                          <td className="px-3 py-2">{ROLE_LEVEL_LABELS[r.person.roleLevel]}</td>
                          <td className="px-3 py-2">{r.person.location || "—"}</td>
                          <td className="px-3 py-2">{r.person.isField ? "Field" : "Corporate"}</td>
                          <td className="px-3 py-2">{r.person.canViewReport ? "Yes" : "No"}</td>
                        </tr>
                      ) : null,
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <Segmented
              name="onDuplicate"
              label="If someone is already on the roster (same email)"
              value={onDuplicate}
              onChange={(v) => setOnDuplicate(v as "skip" | "update")}
              options={[
                { value: "skip", label: "Keep existing" },
                { value: "update", label: "Update from file" },
              ]}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="lg" onClick={onImport} disabled={pending || valid.length === 0}>
                {pending ? "Importing…" : `Import ${valid.length} ${valid.length === 1 ? "person" : "people"}`}
              </Button>
              <Link href="/org/roster" className={buttonVariants({ variant: "outline", size: "lg" })}>
                Cancel
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
