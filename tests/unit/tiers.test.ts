import { describe, expect, it } from "vitest";
import { tierForSequence, tierRanges, validateTiers, type Tier } from "@/lib/pricing/tiers";

const tiers: Tier[] = [
  { label: "Founding", maxOrgs: 50, priceCents: 0, currency: "USD" },
  { label: "Early", maxOrgs: 100, priceCents: 250000, currency: "USD" },
  { label: "Standard", maxOrgs: null, priceCents: 500000, currency: "USD" },
];

describe("tier math", () => {
  it("computes enrollment ranges", () => {
    expect(tierRanges(tiers).map((r) => [r.from, r.to])).toEqual([
      [1, 50],
      [51, 150],
      [151, null],
    ]);
  });

  it("assigns by enrollment sequence", () => {
    expect(tierForSequence(tiers, 1)?.label).toBe("Founding");
    expect(tierForSequence(tiers, 50)?.label).toBe("Founding");
    expect(tierForSequence(tiers, 51)?.label).toBe("Early");
    expect(tierForSequence(tiers, 150)?.label).toBe("Early");
    expect(tierForSequence(tiers, 151)?.label).toBe("Standard");
    expect(tierForSequence(tiers, 100000)?.label).toBe("Standard");
  });

  it("returns null when a capped final tier is full", () => {
    const capped = tiers.slice(0, 2);
    expect(tierForSequence(capped, 150)?.label).toBe("Early");
    expect(tierForSequence(capped, 151)).toBeNull();
    expect(validateTiers(capped).warnings).toHaveLength(1);
  });

  it("rejects unreachable tiers and bad values", () => {
    const bad: Tier[] = [
      { label: "A", maxOrgs: null, priceCents: 0, currency: "USD" },
      { label: "", maxOrgs: 0, priceCents: -1, currency: "USD" },
    ];
    const { errors } = validateTiers(bad);
    expect(errors.join(" ")).toMatch(/unlimited/);
    expect(errors.join(" ")).toMatch(/label is required/);
    expect(errors.join(" ")).toMatch(/whole number/);
    expect(errors.join(" ")).toMatch(/price/);
  });
});
