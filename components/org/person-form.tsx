"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { FormMessage, SubmitButton, TextField, Field } from "@/components/forms";
import { savePerson } from "@/app/org/actions";
import { ROLE_LEVELS, ROLE_LEVEL_LABELS } from "@/lib/roster/schema";
import type { ActionState } from "@/lib/forms";
import type { RosterPerson } from "@/lib/org/queries";
import { cn } from "@/lib/utils";

/** iOS-style segmented control backed by radio inputs (works without JS). */
export function Segmented({
  name,
  label,
  options,
  value,
  onChange,
  error,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col rounded-xl bg-muted p-1" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-2 text-center text-sm font-semibold transition-colors duration-150 ease-out has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
              value === o.value ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </fieldset>
  );
}

export function SwitchRow({
  name,
  label,
  hint,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = `switch-${name}`;
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 rounded-xl bg-muted/60 px-3 py-2">
      <div className="grid">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={(v) => onChange(!!v)} aria-label={label} />
      <input type="hidden" name={name} value={checked ? "on" : ""} />
    </div>
  );
}

export function PersonForm({ person, onDone }: { person?: RosterPerson | null; onDone?: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(savePerson, {});
  const v = state.values;
  const [roleLevel, setRoleLevel] = useState<string>(v?.roleLevel ?? person?.role_level ?? "");
  const [workplace, setWorkplace] = useState<string>(v?.isField ?? (person ? (person.is_field ? "field" : "corporate") : ""));
  const [canView, setCanView] = useState<boolean>(v ? v.canViewReport === "on" : (person?.can_view_report ?? false));
  const [participant, setParticipant] = useState<boolean>(v ? v.isParticipant === "on" : (person?.is_participant ?? true));

  useEffect(() => {
    if (state.ok) {
      toast.success(state.message);
      onDone?.();
    }
  }, [state, onDone]);

  return (
    <form action={action} className="grid gap-4" noValidate>
      {person && <input type="hidden" name="id" value={person.id} />}
      {state.error && <FormMessage state={{ error: state.error }} />}
      <TextField name="fullName" label="Full name" state={state} defaultValue={person?.full_name} required autoComplete="off" />
      <TextField name="title" label="Title / role" state={state} defaultValue={person?.title} required autoComplete="off" />
      <TextField
        name="email"
        label="Email"
        type="email"
        state={state}
        defaultValue={person?.email}
        required
        autoComplete="off"
        hint="A personal email is fine for staff without a work address."
      />
      <Field label="Location / property" htmlFor="location" error={state.fieldErrors?.location}>
        <input
          id="location"
          name="location"
          defaultValue={v?.location ?? person?.location ?? ""}
          list="roster-locations"
          className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </Field>
      <Segmented
        name="isField"
        label="Corporate or field"
        value={workplace}
        onChange={setWorkplace}
        error={state.fieldErrors?.isField}
        options={[
          { value: "corporate", label: "Corporate" },
          { value: "field", label: "Field / property" },
        ]}
      />
      <Segmented
        name="roleLevel"
        label="Role level"
        value={roleLevel}
        onChange={setRoleLevel}
        error={state.fieldErrors?.roleLevel}
        options={ROLE_LEVELS.map((r) => ({ value: r, label: ROLE_LEVEL_LABELS[r] }))}
      />
      <SwitchRow name="canViewReport" label="Can view final report" hint="Gives portal access to the released report." checked={canView} onChange={setCanView} />
      <SwitchRow name="isParticipant" label="Takes the survey" hint="Turn off for report-only viewers (e.g. board members)." checked={participant} onChange={setParticipant} />
      <SubmitButton className="h-11 text-base">{person ? "Save changes" : "Add to roster"}</SubmitButton>
    </form>
  );
}
