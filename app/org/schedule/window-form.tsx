"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/forms";
import { proposeSurveyWindow } from "@/app/org/actions";
import type { ActionState } from "@/lib/forms";

export function WindowForm({ start, end, minDate, resubmit }: { start: string; end: string; minDate: string; resubmit: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(proposeSurveyWindow, {});
  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="startDate" label="Survey opens" type="date" min={minDate} state={state} defaultValue={start} required hint="Invitations go out at 9:00 AM Eastern." />
        <TextField name="endDate" label="Survey closes" type="date" min={minDate} state={state} defaultValue={end} required hint="Closes at 11:59 PM Eastern." />
      </div>
      <p className="text-sm text-muted-foreground">
        We recommend keeping the survey open for about two weeks. Reminders go out automatically on day 3, day 7 and two days before it closes.
      </p>
      <SubmitButton className="h-11 w-full text-base sm:w-auto" pendingLabel="Sending…">
        {resubmit ? "Send new dates for approval" : "Send dates for approval"}
      </SubmitButton>
    </form>
  );
}
