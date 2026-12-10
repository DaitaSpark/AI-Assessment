"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/forms";
import { recomputeAggregate } from "@/app/admin/associations/actions";
import type { ActionState } from "@/lib/forms";

export function RecomputeForm({ associationId }: { associationId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(recomputeAggregate, {});
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="associationId" value={associationId} />
      <FormMessage state={state} />
      <SubmitButton variant="outline" pendingLabel="Recomputing…" className="justify-self-start">
        Recompute now
      </SubmitButton>
    </form>
  );
}
