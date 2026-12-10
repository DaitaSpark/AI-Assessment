"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/forms";
import { addOrgAdmin } from "../actions";
import type { ActionState } from "@/lib/forms";

export function AddAdminForm({ orgId }: { orgId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(addOrgAdmin, {});
  return (
    <form action={action} className="grid gap-3" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="name" label="Name" state={state} required />
        <TextField name="title" label="Title" state={state} />
        <TextField name="email" label="Email" type="email" state={state} required className="sm:col-span-2" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="makePointPerson" className="size-4" /> Make this person the point person (hand-off)
      </label>
      <SubmitButton pendingLabel="Adding…">Add organization admin</SubmitButton>
    </form>
  );
}
