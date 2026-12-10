import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { parseSpreadsheet, guessMapping } from "@/lib/spreadsheet/parse";
import { MEMBER_FIELDS, MEMBER_GUESSES } from "@/lib/associations/member-import";
import { MappingForm } from "./mapping-form";
import { discardMemberImport } from "../../../actions";

export default async function MapImportPage({ params }: PageProps<"/admin/associations/[id]/members/[importId]">) {
  const { id, importId } = await params;
  const supabase = await createClient();
  const { data: imp } = await supabase
    .from("association_member_imports")
    .select("id, association_id, file_name, storage_path, status, headers, row_count")
    .eq("id", importId)
    .eq("association_id", id)
    .maybeSingle();
  if (!imp) notFound();

  if (imp.status !== "pending_mapping") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>This import has already been processed ({imp.status}).</CardTitle>
        </CardHeader>
      </Card>
    );
  }

  const { data: blob } = await supabase.storage.from("member-imports").download(imp.storage_path);
  const preview = blob ? parseSpreadsheet(imp.file_name, new Uint8Array(await blob.arrayBuffer())).rows.slice(0, 5) : [];
  const guess = guessMapping(imp.headers, MEMBER_GUESSES);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading">Map columns: {imp.file_name}</CardTitle>
          <CardDescription>
            {imp.row_count.toLocaleString()} data rows. Tell us which column holds each field. Only the
            organization name is required. All columns are kept regardless.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <MappingForm
            importId={imp.id}
            headers={imp.headers}
            fields={Object.entries(MEMBER_FIELDS).map(([key, f]) => ({ key, label: f.label, required: f.required }))}
            guess={guess}
          />
          <form action={discardMemberImport}>
            <input type="hidden" name="importId" value={imp.id} />
            <button type="submit" className="text-sm font-semibold text-muted-foreground hover:text-destructive">
              Discard this upload
            </button>
          </form>
        </CardContent>
      </Card>
      <Card className="p-0">
        <CardHeader className="pt-4">
          <CardTitle className="text-base">Preview (first 5 rows)</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {imp.headers.map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.map((row, i) => (
                <TableRow key={i}>
                  {imp.headers.map((h) => (
                    <TableCell key={h} className="max-w-[220px] truncate">{row[h]}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
