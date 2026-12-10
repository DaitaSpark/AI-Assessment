"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/forms";
import { Textarea } from "@/components/ui/textarea";
import { regenerateReport, saveReportText, setReportRelease } from "../actions";
import type { ActionState } from "@/lib/forms";

export function ReportTextForm({ reportId, summary, recommendations, showComments }: { reportId: string; summary: string; recommendations: string; showComments: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(saveReportText, {});
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="reportId" value={reportId} />
      <FormMessage state={state} />
      <Field label="Executive summary" htmlFor="executiveSummary">
        <Textarea id="executiveSummary" name="executiveSummary" rows={7} defaultValue={summary} />
      </Field>
      <Field label="Recommendations" htmlFor="recommendations">
        <Textarea id="recommendations" name="recommendations" rows={7} defaultValue={recommendations} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="showComments" defaultChecked={showComments} className="size-4" /> Include participants&apos; comments in the released report
      </label>
      <SubmitButton>Save</SubmitButton>
    </form>
  );
}

export function ReleaseControls({ reportId, assessmentId, status, blockedReason }: { reportId: string; assessmentId: string; status: string; blockedReason: string | null }) {
  const [releaseState, release] = useActionState<ActionState, FormData>(setReportRelease, {});
  const [regenState, regen] = useActionState<ActionState, FormData>(regenerateReport, {});
  const state = releaseState.ok || releaseState.error ? releaseState : regenState;
  return (
    <div className="grid gap-3">
      <FormMessage state={state} />
      {blockedReason && status !== "released" && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{blockedReason}</p>}
      <div className="flex flex-wrap gap-2">
        {status !== "released" ? (
          <form action={release}>
            <input type="hidden" name="reportId" value={reportId} />
            <input type="hidden" name="release" value="true" />
            <SubmitButton disabled={!!blockedReason} pendingLabel="Releasing…">
              Release to organization
            </SubmitButton>
          </form>
        ) : (
          <form action={release}>
            <input type="hidden" name="reportId" value={reportId} />
            <input type="hidden" name="release" value="false" />
            <SubmitButton variant="outline" pendingLabel="Withdrawing…">
              Withdraw report
            </SubmitButton>
          </form>
        )}
        {status !== "released" && (
          <form action={regen}>
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <SubmitButton variant="outline" pendingLabel="Regenerating…">
              Regenerate draft
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
