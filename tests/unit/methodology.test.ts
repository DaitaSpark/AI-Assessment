import { describe, expect, it } from "vitest";
import { generateAggregateContent, generateReportContent, type ScoredResponse } from "@/lib/methodology";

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


describe("association aggregate", () => {
  const org = (v: number, n: number, role: ScoredResponse["role_level"] = "manager", field = true) => ({
    invited: n * 2,
    responses: [...Array(n)].map(() => resp(v, role, field, "X")),
  });

  it("weights each organization equally and never exposes per-org values", () => {
    // one big org at 100, four small orgs at 0 → equal weighting gives 20, pooling would give ~71
    const c = generateAggregateContent({
      associationName: "A",
      orgs: [org(5, 40), org(1, 4), org(1, 4), org(1, 4), org(1, 4)],
      minOrgGroupSize: 5,
      minRespondentGroupSize: 5,
    });
    expect(c.overall.score).toBe(20);
    expect(c.orgCount).toBe(5);
    expect(c.respondentCount).toBe(56);
    expect(c.avgResponseRate).toBe(50);
    expect(JSON.stringify(c)).not.toMatch(/"location"/);
  });

  it("shows a pooled group only with enough organizations and people", () => {
    const c = generateAggregateContent({
      associationName: "A",
      orgs: [org(4, 3, "manager"), org(4, 3, "manager"), org(4, 3, "manager"), org(4, 3, "manager"), { invited: 10, responses: [resp(2, "executive", false, "X"), ...[...Array(3)].map(() => resp(4, "manager", true, "X"))] }],
      minOrgGroupSize: 5,
      minRespondentGroupSize: 5,
    });
    const roles = c.breakdowns.find((b) => b.dimension === "role_level")!.groups;
    expect(roles[0]).toMatchObject({ label: "Manager", orgs: 5, n: 15 });
    expect(roles.find((g) => g.label === "Executive")).toBeUndefined();
    expect(roles.at(-1)).toMatchObject({ label: "1 smaller group not shown", n: null });
  });
});
