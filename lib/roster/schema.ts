import { z } from "zod";

export const ROLE_LEVELS = ["executive", "senior_leader", "manager", "frontline"] as const;
export type RoleLevel = (typeof ROLE_LEVELS)[number];

export const ROLE_LEVEL_LABELS: Record<RoleLevel, string> = {
  executive: "Executive",
  senior_leader: "Senior leader",
  manager: "Manager",
  frontline: "Frontline",
};

export const PERSON_STATUS_LABELS: Record<string, string> = {
  not_invited: "Not invited",
  invited: "Invited",
  opened: "Opened",
  started: "Started",
  completed: "Completed",
  bounced: "Bounced",
  opted_out: "Opted out",
};

const truthy = new Set(["on", "true", "yes", "y", "1", "x", "✓"]);
const bool = z
  .union([z.boolean(), z.string(), z.number(), z.null(), z.undefined()])
  .transform((v) => (typeof v === "boolean" ? v : truthy.has(String(v ?? "").trim().toLowerCase())));

/** Accepts our labels plus common spreadsheet spellings ("Senior Leader", "Front line", "Exec", "Mgr"). */
export function parseRoleLevel(input: unknown): RoleLevel | null {
  const s = String(input ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (!s) return null;
  if (["executive", "exec", "csuite", "clevel", "owner", "principal"].includes(s)) return "executive";
  if (["seniorleader", "senior", "seniorleadership", "director", "vp", "vicepresident", "srleader"].includes(s)) return "senior_leader";
  if (["manager", "mgr", "management", "supervisor", "gm", "generalmanager"].includes(s)) return "manager";
  if (["frontline", "front", "staff", "associate", "employee", "hourly", "teammember"].includes(s)) return "frontline";
  return null;
}

/** Corporate vs. field from a spreadsheet cell: "Field", "Property", "Corporate", "HQ", yes/no. */
export function parseIsField(input: unknown): boolean | null {
  const s = String(input ?? "").trim().toLowerCase();
  if (!s) return null;
  if (["field", "property", "hotel", "onsite", "on-site", "site", "distributed", "yes", "y", "true", "1"].includes(s)) return true;
  if (["corporate", "corp", "hq", "headquarters", "office", "home office", "no", "n", "false", "0"].includes(s)) return false;
  return null;
}

export const personSchema = z.object({
  fullName: z.string().trim().min(1, "Enter a name.").max(160),
  title: z.string().trim().min(1, "Enter a title or role.").max(160),
  // PROVISIONAL(§12.2): personal email addresses are allowed for field staff.
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  roleLevel: z.enum(ROLE_LEVELS, { message: "Choose a role level." }),
  location: z.string().trim().max(160).optional().default(""),
  isField: z.union([z.literal("field"), z.literal("corporate")], { message: "Choose corporate or field." }).transform((v) => v === "field"),
  canViewReport: bool,
  isParticipant: bool,
});
export type PersonInput = z.output<typeof personSchema>;

/** A person already normalized in the browser (bulk import); re-validated on the server. */
export const personRecordSchema = personSchema.extend({
  isField: z.boolean(),
  canViewReport: z.boolean(),
  isParticipant: z.boolean(),
});

/** Columns a roster spreadsheet can map to. */
export const ROSTER_FIELDS = {
  fullName: { label: "Full name", required: true, aliases: ["name", "full name", "employee name", "participant"] },
  firstName: { label: "First name (combined with last)", required: false, aliases: ["first name", "first", "given name"] },
  lastName: { label: "Last name", required: false, aliases: ["last name", "last", "surname", "family name"] },
  title: { label: "Title / role", required: true, aliases: ["title", "job title", "position", "role"] },
  email: { label: "Email", required: true, aliases: ["email", "email address", "e-mail", "work email"] },
  roleLevel: { label: "Role level", required: false, aliases: ["role level", "level", "leadership level", "tier"] },
  location: { label: "Location / property", required: false, aliases: ["location", "property", "hotel", "site", "region"] },
  isField: { label: "Corporate or field", required: false, aliases: ["corporate/field", "corporate or field", "field", "type", "office type"] },
  canViewReport: { label: "Can view report", required: false, aliases: ["can view report", "report viewer", "report access"] },
} as const;
export type RosterField = keyof typeof ROSTER_FIELDS;
export type RosterMapping = Partial<Record<RosterField, string>>;

export type RosterRowResult =
  | { ok: true; row: number; person: PersonInput }
  | { ok: false; row: number; errors: string[]; raw: Record<string, unknown> };

/**
 * Turn one spreadsheet row into a validated person. Missing role level /
 * corporate-field values fall back to the defaults the user picked.
 */
export function rosterRowToPerson(
  raw: Record<string, unknown>,
  mapping: RosterMapping,
  rowNumber: number,
  defaults: { roleLevel?: RoleLevel; isField?: boolean } = {},
): RosterRowResult {
  const get = (f: RosterField) => (mapping[f] ? raw[mapping[f]!] : undefined);
  const str = (v: unknown) => (v == null ? "" : String(v).trim());

  const fullName = str(get("fullName")) || [str(get("firstName")), str(get("lastName"))].filter(Boolean).join(" ");
  const roleLevelRaw = get("roleLevel");
  const roleLevel = parseRoleLevel(roleLevelRaw) ?? (str(roleLevelRaw) ? null : defaults.roleLevel ?? null);
  const isFieldRaw = get("isField");
  const isField = parseIsField(isFieldRaw) ?? (str(isFieldRaw) ? null : defaults.isField ?? null);

  const errors: string[] = [];
  if (roleLevel === null) errors.push(str(roleLevelRaw) ? `Unknown role level "${str(roleLevelRaw)}"` : "Role level is missing");
  if (isField === null) errors.push(str(isFieldRaw) ? `Unknown corporate/field value "${str(isFieldRaw)}"` : "Corporate/field is missing");

  const parsed = personSchema.safeParse({
    fullName,
    title: str(get("title")),
    email: str(get("email")),
    roleLevel: roleLevel ?? "manager",
    location: str(get("location")),
    isField: isField === null ? "corporate" : isField ? "field" : "corporate",
    canViewReport: get("canViewReport") ?? false,
    isParticipant: true,
  });
  if (!parsed.success) errors.unshift(...parsed.error.issues.map((i) => i.message));
  if (errors.length || !parsed.success) return { ok: false, row: rowNumber, errors, raw };
  return { ok: true, row: rowNumber, person: parsed.data };
}

/** Header patterns for automatic column mapping (checked in this order). */
export const ROSTER_GUESS: Record<RosterField, RegExp> = {
  email: /e-?mail/i,
  roleLevel: /(role|leadership)\s*level|^level$|^tier$/i,
  isField: /corporate|field|office\s*type|^type$/i,
  canViewReport: /report/i,
  fullName: /^(full\s*)?name$|employee\s*name|participant/i,
  firstName: /first|given/i,
  lastName: /last|surname|family/i,
  title: /title|position|job|^role$/i,
  location: /location|property|hotel|site|region/i,
};
