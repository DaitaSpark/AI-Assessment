"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/forms";
import { initialActionState } from "@/lib/forms";
import { inviteAssociationAdmin } from "../../actions";

export function InviteAdminForm({ associationId }: { associationId: string }) {
  const [state, action] = useActionState(inviteAssociationAdmin, initialActionState);
  return (
    <form action={action} className="grid gap-3" key={state.ok ? state.message : "form"}>
      <input type="hidden" name="associationId" value={associationId} />
      <FormMessage state={state} />
      <TextField name="fullName" label="Full name" state={state.ok ? undefined : state} required />
      <TextField name="email" label="Email" type="email" state={state.ok ? undefined : state} required />
      <SubmitButton className="h-9 font-semibold" pendingLabel="Inviting…">
        Invite admin
      </SubmitButton>
    </form>
  );
}
