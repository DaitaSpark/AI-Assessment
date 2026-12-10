"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/forms";
import { initialActionState } from "@/lib/forms";
import { createAssociation } from "../actions";

export function NewAssociationForm() {
  const [state, action] = useActionState(createAssociation, initialActionState);
  return (
    <form action={action} className="grid gap-4">
      <FormMessage state={state} />
      <TextField name="name" label="Association name" state={state} required placeholder="IHG Owners Association" />
      <TextField name="shortName" label="Short name" state={state} placeholder="IHG OA" hint="Used in emails and headers." />
      <TextField
        name="slug"
        label="Sign-up link"
        state={state}
        placeholder="ihg-oa"
        hint="Members sign up at /join/<this>. Leave blank to generate from the name."
      />
      <div>
        <SubmitButton className="h-9 font-semibold" pendingLabel="Creating…">
          Create association
        </SubmitButton>
      </div>
    </form>
  );
}
