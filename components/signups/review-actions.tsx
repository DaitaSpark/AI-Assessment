"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton, selectClass } from "@/components/forms";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/forms";
import { REJECTION_REASONS } from "@/lib/signups/schema";
import { approveSignupAction, rejectSignupAction } from "@/app/admin/signups/actions";

export function ReviewActions({ signupId }: { signupId: string }) {
  const [approveState, approve] = useActionState(approveSignupAction, initialActionState);
  const [rejectState, reject] = useActionState(rejectSignupAction, initialActionState);
  const [reason, setReason] = useState("not_a_member");
  const done = approveState.ok || rejectState.ok;

  if (done) {
    return (
      <div className="grid gap-3">
        <FormMessage state={approveState.ok ? approveState : rejectState} />
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <form action={approve} className="grid gap-2">
        <input type="hidden" name="signupId" value={signupId} />
        <FormMessage state={approveState} />
        <SubmitButton className="h-10 font-semibold" pendingLabel="Approving…">
          Approve membership & enroll
        </SubmitButton>
      </form>

      <form action={reject} className="grid gap-3 border-t pt-5">
        <input type="hidden" name="signupId" value={signupId} />
        <FormMessage state={rejectState} />
        <Field label="Reject with reason" htmlFor="reason">
          <select id="reason" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} className={selectClass}>
            {Object.entries(REJECTION_REASONS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={reason === "other" ? "Note to the applicant (required)" : "Additional note (optional)"}
          htmlFor="note"
          hint="Included in the polite, templated rejection email."
        >
          <Textarea id="note" name="note" rows={3} />
        </Field>
        <SubmitButton variant="destructive" className="h-10 font-semibold" pendingLabel="Rejecting…">
          Reject & email applicant
        </SubmitButton>
      </form>
    </div>
  );
}
