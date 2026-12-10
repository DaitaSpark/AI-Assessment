"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/forms";
import { closeSurveyNow, runSchedulerNow, startSurveyNow } from "../actions";
import type { ActionState } from "@/lib/forms";

export function SurveyControls({ assessmentId, status }: { assessmentId: string; status: string }) {
  const [runState, run] = useActionState<ActionState, FormData>(runSchedulerNow, {});
  const [startState, start] = useActionState<ActionState, FormData>(startSurveyNow, {});
  const [closeState, close] = useActionState<ActionState, FormData>(closeSurveyNow, {});
  return (
    <div className="grid gap-3">
      <FormMessage state={startState.ok || startState.error ? startState : closeState.ok || closeState.error ? closeState : runState} />
      <div className="flex flex-wrap gap-2">
        {status === "scheduled" && (
          <form action={start}>
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <SubmitButton pendingLabel="Starting…">Start survey now</SubmitButton>
          </form>
        )}
        {status === "live" && (
          <form action={close}>
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <SubmitButton variant="outline" pendingLabel="Closing…">
              Close survey now
            </SubmitButton>
          </form>
        )}
        <form action={run}>
          <SubmitButton variant="outline" pendingLabel="Running…">
            Run scheduler now
          </SubmitButton>
        </form>
      </div>
      <p className="text-xs text-muted-foreground">
        The scheduler runs hourly on its own (launch at the start time, reminders on day 3, day 7 and 2 days before close, then close).
      </p>
    </div>
  );
}
