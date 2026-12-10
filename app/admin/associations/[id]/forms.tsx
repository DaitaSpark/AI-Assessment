"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, TextField } from "@/components/forms";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { initialActionState } from "@/lib/forms";
import type { AssociationSettings, Branding } from "@/lib/associations/branding";
import { updateAssociation, uploadLogo } from "../actions";

export function DetailsForm({
  association: a,
}: {
  association: {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    branding: Branding;
    settings: AssociationSettings;
  };
}) {
  const [state, action] = useActionState(updateAssociation, initialActionState);
  const v = (k: string, fallback: string | number) => state.values?.[k] ?? String(fallback);

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="id" value={a.id} />
      <FormMessage state={state} />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">Association</legend>
        <TextField name="name" label="Name" state={state} defaultValue={a.name} required />
        <TextField name="shortName" label="Short name" state={state} defaultValue={a.branding.shortName} />
        <TextField
          name="slug"
          label="Sign-up link slug"
          state={state}
          defaultValue={a.slug}
          required
          hint="Changing this breaks links already emailed to members."
        />
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
          <input type="checkbox" name="is_active" defaultChecked={state.values ? state.values.is_active === "on" : a.isActive} className="size-4 accent-primary" />
          Active (sign-up page accepts new enrollments)
        </label>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">Branding & landing page</legend>
        <Field label="Primary color" htmlFor="primaryColor" error={state.fieldErrors?.primaryColor}>
          <div className="flex gap-2">
            <Input id="primaryColor" name="primaryColor" defaultValue={v("primaryColor", a.branding.primaryColor)} className="h-9 font-mono" />
          </div>
        </Field>
        <Field label="Accent color" htmlFor="accentColor" error={state.fieldErrors?.accentColor}>
          <Input id="accentColor" name="accentColor" defaultValue={v("accentColor", a.branding.accentColor)} className="h-9 font-mono" />
        </Field>
        <TextField
          name="landingHeadline"
          label="Landing headline"
          state={state}
          defaultValue={a.branding.landingHeadline}
          className="sm:col-span-2"
          placeholder={`AI Leadership Assessment for ${a.branding.shortName || a.name} members`}
        />
        <Field label="Landing text" htmlFor="landingBody" error={state.fieldErrors?.landingBody} className="sm:col-span-2">
          <Textarea id="landingBody" name="landingBody" rows={4} defaultValue={v("landingBody", a.branding.landingBody)} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">Privacy & roster thresholds</legend>
        <TextField
          name="minRespondentGroupSize"
          label="Min respondents per breakdown"
          type="number"
          min={3}
          state={state}
          defaultValue={a.settings.minRespondentGroupSize}
          hint="Breakdowns with fewer respondents are hidden (k-anonymity)."
        />
        <TextField
          name="minOrgGroupSize"
          label="Min organizations per aggregate"
          type="number"
          min={3}
          state={state}
          defaultValue={a.settings.minOrgGroupSize}
          hint="Association aggregates need at least this many organizations."
        />
        <TextField
          name="minFieldSharePct"
          label="Field representation warning (%)"
          type="number"
          min={0}
          max={100}
          state={state}
          defaultValue={Math.round(a.settings.minFieldShare * 100)}
          hint="Warn point people when field staff are below this share of the roster."
        />
        <TextField
          name="minParticipants"
          label="Minimum roster size"
          type="number"
          min={1}
          state={state}
          defaultValue={a.settings.minParticipants}
        />
      </fieldset>

      <div>
        <SubmitButton className="h-9 font-semibold">Save changes</SubmitButton>
      </div>
    </form>
  );
}

export function LogoForm({ id }: { id: string }) {
  const [state, action] = useActionState(uploadLogo, initialActionState);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <Input type="file" name="logo" accept="image/png,image/jpeg,image/svg+xml,image/webp" required />
      <FormMessage state={state} />
      <SubmitButton variant="outline" className="h-9" pendingLabel="Uploading…">
        Upload logo
      </SubmitButton>
    </form>
  );
}
