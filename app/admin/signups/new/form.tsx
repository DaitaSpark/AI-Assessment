"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextField, selectClass } from "@/components/forms";
import { initialActionState } from "@/lib/forms";
import { createSignupOnBehalf } from "../actions";

export function OnBehalfForm({ associations }: { associations: { id: string; name: string }[] }) {
  const [state, action] = useActionState(createSignupOnBehalf, initialActionState);
  if (state.ok) {
    return (
      <div className="grid gap-4">
        <FormMessage state={state} />
        <Link href="/admin/signups?view=all" className="text-sm font-semibold text-primary">
          View all sign-ups
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-5">
      <FormMessage state={state} />
      <Field label="Association" htmlFor="associationId" error={state.fieldErrors?.associationId}>
        <select id="associationId" name="associationId" defaultValue={state.values?.associationId ?? associations[0]?.id} className={selectClass}>
          {associations.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="orgName" label="Organization name" state={state} required />
        <TextField name="memberId" label="Member ID" state={state} />
        <TextField name="submitterName" label="Submitted by (name)" state={state} required />
        <TextField name="submitterEmail" label="Submitted by (email)" type="email" state={state} required />
        <TextField name="submitterTitle" label="Submitter title" state={state} />
        <span />
        <TextField name="pointPersonName" label="Point person name" state={state} required />
        <TextField name="pointPersonEmail" label="Point person email" type="email" state={state} required />
        <TextField name="pointPersonTitle" label="Point person title" state={state} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="skipVerification" className="size-4 accent-primary" />
        I&apos;ve confirmed membership myself — enroll even if the member list doesn&apos;t match
      </label>
      <div>
        <SubmitButton className="h-9 font-semibold">Submit sign-up</SubmitButton>
      </div>
    </form>
  );
}
