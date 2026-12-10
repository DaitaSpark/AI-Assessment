/**
 * Organization-name normalization for membership verification (AGENTS.md §4).
 * Used at member-import time (stored as association_members.normalized_name)
 * and at sign-up time, so both sides normalize identically.
 */

/** Legal / generic suffix tokens stripped from the END of a name (repeatedly). */
const SUFFIX_TOKENS = new Set([
  "llc", "inc", "incorporated", "corp", "corporation", "co", "company",
  "ltd", "limited", "group", "grp", "holdings", "holding", "lp", "llp", "plc",
  "pllc", "pc", "partners", "partnership", "enterprises", "ent", "the",
]);

const LEADING_TOKENS = new Set(["the"]);

export function normalizeOrgName(input: string | null | undefined): string {
  if (!input) return "";
  let s = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip diacritics
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\+/g, " and ")
    .replace(/['’`.]/g, "") // O'Brien -> obrien, L.L.C. -> llc
    .replace(/[^a-z0-9]+/g, " ") // punctuation -> space
    .replace(/\s+/g, " ")
    .trim();

  let tokens = s.split(" ").filter(Boolean);
  while (tokens.length > 1 && LEADING_TOKENS.has(tokens[0])) tokens = tokens.slice(1);
  while (tokens.length > 1 && SUFFIX_TOKENS.has(tokens[tokens.length - 1])) tokens = tokens.slice(0, -1);
  s = tokens.join(" ");
  return s;
}

/** Free / personal mailbox providers: never a useful org-identity signal. */
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "hotmail.com", "outlook.com",
  "live.com", "msn.com", "aol.com", "icloud.com", "me.com", "mac.com", "proton.me",
  "protonmail.com", "comcast.net", "att.net", "verizon.net", "sbcglobal.net", "gmx.com",
  "mail.com", "zoho.com", "yandex.com",
]);

export function emailDomain(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.lastIndexOf("@");
  if (at < 0) return null;
  const domain = email.slice(at + 1).trim().toLowerCase().replace(/\.$/, "");
  return domain || null;
}

/** Organization domain from an email or a website/domain value; null for free mail. */
export function orgDomain(value: string | null | undefined): string | null {
  if (!value) return null;
  let d = value.includes("@") ? emailDomain(value) : value.trim().toLowerCase();
  if (!d) return null;
  d = d.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  if (!d.includes(".") || FREE_EMAIL_DOMAINS.has(d)) return null;
  return d;
}

export function isFreeEmailDomain(domain: string | null | undefined): boolean {
  return !!domain && FREE_EMAIL_DOMAINS.has(domain.toLowerCase());
}

export function normalizeMemberId(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = String(value).trim().toLowerCase().replace(/\s+/g, "");
  return v || null;
}
