/**
 * Pricing tier math (AGENTS.md §5). Tiers are ordered; each covers the next
 * `maxOrgs` enrollments (null = unlimited). Pure functions — the race-safe
 * assignment itself happens in the database (Phase 3), which mirrors this.
 */
export type Tier = {
  id?: string;
  label: string;
  maxOrgs: number | null;
  priceCents: number;
  currency: string;
};

export type TierRange = Tier & { from: number; to: number | null };

/** Attach enrollment ranges: Tier 1 = orgs 1..X, Tier 2 = X+1..X+Y, … */
export function tierRanges(tiers: Tier[]): TierRange[] {
  let start = 1;
  const out: TierRange[] = [];
  for (const t of tiers) {
    const to = t.maxOrgs == null ? null : start + t.maxOrgs - 1;
    out.push({ ...t, from: start, to });
    if (to == null) break; // nothing after an unlimited tier is reachable
    start = to + 1;
  }
  return out;
}

/** Tier for the Nth enrolled organization (1-based), or null if enrollment is full. */
export function tierForSequence(tiers: Tier[], seq: number): TierRange | null {
  if (!Number.isInteger(seq) || seq < 1) throw new Error("seq must be a positive integer");
  return tierRanges(tiers).find((r) => seq >= r.from && (r.to == null || seq <= r.to)) ?? null;
}

export type TierValidation = { errors: string[]; warnings: string[] };

export function validateTiers(tiers: Tier[]): TierValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (tiers.length === 0) errors.push("Add at least one tier.");
  tiers.forEach((t, i) => {
    const n = i + 1;
    if (!t.label.trim()) errors.push(`Tier ${n}: label is required.`);
    if (t.maxOrgs != null && (!Number.isInteger(t.maxOrgs) || t.maxOrgs < 1))
      errors.push(`Tier ${n}: max organizations must be a whole number ≥ 1, or unlimited.`);
    if (!Number.isInteger(t.priceCents) || t.priceCents < 0)
      errors.push(`Tier ${n}: price must be zero or more.`);
    if (t.maxOrgs == null && i < tiers.length - 1)
      errors.push(`Tier ${n} is unlimited, so the tiers after it can never be reached.`);
  });
  if (tiers.length > 0 && tiers[tiers.length - 1].maxOrgs != null) {
    warnings.push(
      "The last tier is capped. When it fills up, enrollment closes and new sign-ups are queued for review.",
    );
  }
  return { errors, warnings };
}
