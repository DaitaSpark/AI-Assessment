import type { z } from "zod";

/** Standard return shape for form server actions used with useActionState. */
export type ActionState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Echo of submitted values so the form can re-render them after an error. */
  values?: Record<string, string>;
};

export const initialActionState: ActionState = {};

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  formData.forEach((v, k) => {
    if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  });
  return out;
}

/** Friendly text for common Postgres errors surfaced through PostgREST. */
export function dbErrorMessage(error: { code?: string; message: string } | null | undefined): string {
  if (!error) return "Something went wrong.";
  switch (error.code) {
    case "23505":
      return "That already exists (duplicate value).";
    case "23503":
      return "This is still referenced by other records and can't be removed.";
    case "42501":
      return "You don't have permission to do that.";
    case "23514":
      return "One of the values isn't allowed.";
    default:
      return error.message;
  }
}
