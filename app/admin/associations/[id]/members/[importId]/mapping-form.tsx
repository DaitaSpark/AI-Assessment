"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, selectClass } from "@/components/forms";
import { initialActionState } from "@/lib/forms";
import { completeMemberImport } from "../../../actions";

export function MappingForm({
  importId,
  headers,
  fields,
  guess,
}: {
  importId: string;
  headers: string[];
  fields: { key: string; label: string; required: boolean }[];
  guess: Record<string, string | undefined>;
}) {
  const [state, action] = useActionState(completeMemberImport, initialActionState);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="importId" value={importId} />
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`} htmlFor={`map_${f.key}`}>
            <select
              id={`map_${f.key}`}
              name={`map_${f.key}`}
              defaultValue={guess[f.key] ?? ""}
              required={f.required}
              className={selectClass}
            >
              <option value="">{f.required ? "Choose a column…" : "— Not in this file —"}</option>
              {headers.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </div>
      <div>
        <SubmitButton className="h-9 font-semibold" pendingLabel="Importing…">
          Import members
        </SubmitButton>
      </div>
    </form>
  );
}
