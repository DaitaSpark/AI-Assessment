import { z } from "zod";

const name = z.string().trim().min(2, "Required.").max(120);
const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
const title = z.string().trim().max(120).optional().default("");

export const signupSchema = z
  .object({
    orgName: z.string().trim().min(2, "Enter your organization's name.").max(200),
    memberId: z.string().trim().max(60).optional().default(""),
    submitterName: name,
    submitterEmail: email,
    submitterTitle: title,
    pointPersonIsSubmitter: z
      .string()
      .optional()
      .transform((v) => v === "on" || v === "true"),
    pointPersonName: z.string().trim().max(120).optional().default(""),
    pointPersonTitle: title,
    pointPersonEmail: z.string().trim().toLowerCase().max(254).optional().default(""),
  })
  .superRefine((v, ctx) => {
    if (!v.pointPersonIsSubmitter) {
      if (v.pointPersonName.length < 2) {
        ctx.addIssue({ code: "custom", path: ["pointPersonName"], message: "Who will coordinate the assessment?" });
      }
      if (!z.string().email().safeParse(v.pointPersonEmail).success) {
        ctx.addIssue({ code: "custom", path: ["pointPersonEmail"], message: "Enter a valid email address." });
      }
    }
  })
  .transform((v) => ({
    ...v,
    pointPersonName: v.pointPersonIsSubmitter ? v.submitterName : v.pointPersonName,
    pointPersonTitle: v.pointPersonIsSubmitter ? v.submitterTitle : v.pointPersonTitle,
    pointPersonEmail: v.pointPersonIsSubmitter ? v.submitterEmail : v.pointPersonEmail,
  }));

export type SignupInput = z.output<typeof signupSchema>;

export const REJECTION_REASONS = {
  not_a_member: {
    label: "Not a member of the association",
    text: "We weren't able to confirm that your organization is a current member of {association}. This assessment is offered as a member benefit.",
  },
  insufficient_info: {
    label: "Couldn't verify with the information provided",
    text: "We weren't able to verify your organization's membership with the information provided.",
  },
  duplicate: {
    label: "Organization already enrolled",
    text: "Your organization is already enrolled in the {association} assessment program.",
  },
  other: { label: "Other (write a note)", text: "" },
} as const;
export type RejectionReason = keyof typeof REJECTION_REASONS;
