import { emailDomain, normalizeMemberId, normalizeOrgName, orgDomain } from "@/lib/matching/normalize";

/** Fields we map from the association's member spreadsheet. */
export const MEMBER_FIELDS = {
  org_name: { label: "Organization name", required: true, guess: /^(org|organi[sz]ation|company|member|account|business)[ _-]?(name)?$|^name$/i },
  member_id: { label: "Member ID", required: false, guess: /member.?(id|number|no|#)|account.?(id|number)|^id$/i },
  domain: { label: "Website or email domain", required: false, guess: /domain|website|web.?site|url/i },
  contact_name: { label: "Contact name", required: false, guess: /contact.?name|primary.?contact|^contact$|full.?name/i },
  contact_email: { label: "Contact email", required: false, guess: /e-?mail/i },
} as const;

export type MemberField = keyof typeof MEMBER_FIELDS;
export type MemberMapping = Partial<Record<MemberField, string>>;

export const MEMBER_GUESSES = Object.fromEntries(
  Object.entries(MEMBER_FIELDS).map(([k, v]) => [k, v.guess]),
) as Record<MemberField, RegExp>;

export type MemberRow = {
  org_name: string;
  normalized_name: string;
  member_id: string | null;
  email_domain: string | null;
  contact_name: string | null;
  contact_email: string | null;
  raw: Record<string, string>;
};

/** Turn parsed sheet rows into member rows. Rows without an org name are skipped. */
export function buildMemberRows(
  rows: Record<string, string>[],
  mapping: MemberMapping,
): { members: MemberRow[]; skipped: number } {
  if (!mapping.org_name) throw new Error("Map the organization name column.");
  const members: MemberRow[] = [];
  let skipped = 0;
  for (const raw of rows) {
    const orgName = (raw[mapping.org_name] ?? "").trim();
    const normalized = normalizeOrgName(orgName);
    if (!orgName || !normalized) {
      skipped++;
      continue;
    }
    const contactEmail = mapping.contact_email ? (raw[mapping.contact_email] ?? "").trim().toLowerCase() || null : null;
    const domainSource = mapping.domain ? raw[mapping.domain] : null;
    members.push({
      org_name: orgName,
      normalized_name: normalized,
      member_id: mapping.member_id ? normalizeMemberId(raw[mapping.member_id]) : null,
      email_domain: orgDomain(domainSource) ?? orgDomain(contactEmail) ?? null,
      contact_name: mapping.contact_name ? (raw[mapping.contact_name] ?? "").trim() || null : null,
      contact_email: contactEmail && emailDomain(contactEmail) ? contactEmail : null,
      raw,
    });
  }
  return { members, skipped };
}
