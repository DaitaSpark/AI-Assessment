"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, Field } from "@/components/forms";
import { Textarea } from "@/components/ui/textarea";
import { reviewLaunch } from "../actions";
import type { ActionState } from "@/lib/forms";

export function ReviewForm({ assessmentId }: { assessmentId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(reviewLaunch, {});
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <FormMessage state={state} />
      <Field label="Note to the point person" htmlFor="notes" error={state.fieldErrors?.notes} hint="Required when requesting changes.">
        <Textarea id="notes" name="notes" rows={3} defaultValue={state.values?.notes ?? ""} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="decision" value="approve" pendingLabel="Saving…">
          Approve launch
        </SubmitButton>
        <SubmitButton name="decision" value="request_changes" variant="outline" pendingLabel="Saving…">
          Request changes
        </SubmitButton>
      </div>
    </form>
  );
}
