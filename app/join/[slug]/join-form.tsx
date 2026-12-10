"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/forms";
import { submitJoin, type JoinState } from "./actions";

const OUTCOME_COPY = {
  enrolled_free: (o: { orgName: string }) => ({
    title: "You're enrolled!",
    body: `${o.orgName} is enrolled. Your point person will receive an email invitation to set up the assessment — usually within a few minutes.`,
  }),
  enrolled_payment: (o: { orgName: string; amount: string }) => ({
    title: "Thanks — your membership is confirmed",
    body: `${o.orgName} has been enrolled at ${o.amount}. Our team will contact you about payment, and your point person will be invited as soon as it's arranged.`,
  }),
  pending_review: () => ({
    title: "Thanks — we received your sign-up",
    body: "We couldn't automatically confirm your membership, so our team will review it (usually within two business days) and email you with next steps.",
  }),
  duplicate: (o: { contactName: string | null }) => ({
    title: "Your organization is already enrolled",
    body: o.contactName
      ? `Good news — your organization is already signed up. Please contact ${o.contactName}, your organization's point person, to be added to the assessment.`
      : "Good news — your organization is already signed up. Please contact your organization's point person to be added to the assessment.",
  }),
  enrollment_closed: () => ({
    title: "Thanks — we received your sign-up",
    body: "Enrollment is currently full. Our team will review your request and contact you directly.",
  }),
} as const;

export function JoinForm({ slug, associationName, color }: { slug: string; associationName: string; color: string }) {
  const [state, action] = useActionState<JoinState, FormData>(submitJoin, {});
  const [isPointPerson, setIsPointPerson] = useState(state.values ? state.values.pointPersonIsSubmitter === "on" : true);

  if (state.ok && state.outcome && state.outcome.kind !== "rate_limited") {
    const o = state.outcome;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const copy = (OUTCOME_COPY[o.kind] as (x: any) => { title: string; body: string })(o);
    return (
      <div role="status" className="grid gap-3 py-6 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full text-2xl text-white" style={{ background: color }}>
          ✓
        </div>
        <h2 className="font-heading text-2xl font-bold">{copy.title}</h2>
        <p className="text-muted-foreground">{copy.body}</p>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-5" noValidate>
      <input type="hidden" name="slug" value={slug} />
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div>
        <h2 className="font-heading text-xl font-bold">Sign up your organization</h2>
        <p className="text-sm text-muted-foreground">For {associationName} member organizations.</p>
      </div>
      <FormMessage state={state} />

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-bold">Organization</legend>
        <TextField name="orgName" label="Organization name" state={state} required autoComplete="organization" />
        <TextField name="memberId" label="Member ID (optional)" state={state} hint="Speeds up verification if you know it." />
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-bold">About you</legend>
        <TextField name="submitterName" label="Your name" state={state} required autoComplete="name" />
        <TextField name="submitterTitle" label="Your title" state={state} autoComplete="organization-title" />
        <TextField name="submitterEmail" label="Your work email" type="email" state={state} required autoComplete="email" className="sm:col-span-2" />
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-bold">Point person</legend>
        <p className="-mt-1 text-xs text-muted-foreground">
          The person who will coordinate the assessment: build the list of people to survey and choose dates.
        </p>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            name="pointPersonIsSubmitter"
            checked={isPointPerson}
            onChange={(e) => setIsPointPerson(e.target.checked)}
            className="size-4"
            style={{ accentColor: color }}
          />
          I&apos;ll be the point person
        </label>
        {!isPointPerson && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField name="pointPersonName" label="Point person's name" state={state} required />
            <TextField name="pointPersonTitle" label="Point person's title" state={state} />
            <TextField name="pointPersonEmail" label="Point person's work email" type="email" state={state} required className="sm:col-span-2" />
          </div>
        )}
      </fieldset>

      <SubmitButton className="h-11 text-base font-bold text-white" style={{ background: color }} pendingLabel="Submitting…">
        Sign up
      </SubmitButton>
      <p className="text-center text-xs text-muted-foreground">
        We&apos;ll use these details only to run your organization&apos;s assessment.
      </p>
    </form>
  );
}
