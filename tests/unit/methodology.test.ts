import { describe, expect, it } from "vitest";
import { generateReportContent, type ScoredResponse } from "@/lib/methodology";

const resp = (v: number, role: ScoredResponse["role_level"], field: boolean, location: string, comment?: string): ScoredResponse => ({
  answers: { q1: v, q2: v, q3: v, q4: v, q5: "weekly", q6: v, ...(comment ? { q7: comment } : {}) },
  role_level: role,
  is_field: field,
  location,
});

const base = { orgName: "Org", associationName: "Assoc", window: { start: null, end: null }, minGroupSize: 5 };

describe("placeholder methodology", () => {
  it("scores 1–5 answers onto 0–100 and reports participation", () => {
    const rs = [...Array(5)].map(() => resp(5, "manager", true, "A"));
    const c = generateReportContent({ ...base, invited: 10, responses: rs });
    expect(c.overall.score).toBe(100);
    expect(c.placeholder).toBe(true);
    expect(c.participation).toEqual({ invited: 10, completed: 5, responseRate: 50 });
    expect(c.sections.every((s) => s.score === 100 && s.distribution[4] === 100)).toBe(true);
    expect(c.choices[0].options.find((o) => o.label === "Weekly")?.pct).toBe(100);
  });

  it("never shows a group below the minimum size; merges small groups", () => {
    const rs = [
      ...[...Array(6)].map(() => resp(4, "manager", true, "Big Hotel")),
      ...[...Array(2)].map(() => resp(1, "executive", false, "HQ")),
      ...[...Array(3)].map(() => resp(2, "frontline", true, "Small Inn")),
    ];
    const c = generateReportContent({ ...base, invited: 20, responses: rs });
    const loc = c.breakdowns.find((b) => b.dimension === "location")!;
    expect(loc.groups.map((g) => g.label)).toEqual(["Big Hotel", "Other groups"]);
    expect(loc.groups[1]).toMatchObject({ n: 5, suppressed: true });
    const roles = c.breakdowns.find((b) => b.dimension === "role_level")!;
    expect(roles.groups.find((g) => g.label === "Executive")).toBeUndefined();
    for (const b of c.breakdowns) for (const g of b.groups) expect(g.n === null || g.n >= 5).toBe(true);
  });

  it("with fewer than k responses: no breakdowns and no comments", () => {
    const c = generateReportContent({ ...base, invited: 10, responses: [resp(3, "manager", true, "A", "secret comment")] });
    expect(c.breakdowns).toEqual([]);
    expect(c.comments).toEqual([]);
    expect(c.notes.join(" ")).toMatch(/fewer than 5/);
  });

  it("includes comments once there are enough responses", () => {
    const rs = [...Array(5)].map((_, i) => resp(3, "manager", true, "A", `comment ${i}`));
    expect(generateReportContent({ ...base, invited: 5, responses: rs }).comments.sort()).toEqual(["comment 0", "comment 1", "comment 2", "comment 3", "comment 4"]);
  });
});
