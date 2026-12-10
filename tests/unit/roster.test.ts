import { describe, expect, it } from "vitest";
import { computeCoverage } from "@/lib/roster/coverage";
import { evaluateLaunchRules, AUTO_APPROVAL_ENABLED } from "@/lib/launch/rules";
import { parseIsField, parseRoleLevel, rosterRowToPerson, ROSTER_GUESS } from "@/lib/roster/schema";
import { guessMapping } from "@/lib/spreadsheet/parse";
import { surveyClosesAt, surveyOpensAt, toZonedDateInput } from "@/lib/dates";

const person = (role_level: "executive" | "senior_leader" | "manager" | "frontline", is_field: boolean, location = "", is_participant = true) => ({
  role_level,
  is_field,
  location,
  is_participant,
});

describe("computeCoverage", () => {
  it("counts participants only and warns about thin field representation", () => {
    const c = computeCoverage(
      [person("executive", false, "HQ"), person("manager", false, "HQ"), person("manager", true, "Austin"), person("executive", false, "", false)],
      { minParticipants: 3, minFieldShare: 0.5 },
    );
    expect(c.participants).toBe(3);
    expect(c.field).toBe(1);
    expect(c.corporate).toBe(2);
    expect(c.byLocation[0]).toEqual({ location: "HQ", count: 2, field: 0 });
    expect(c.warnings.map((w) => w.code).sort()).toEqual(["no_frontline", "thin_field"]);
  });

  it("warns when there are too few participants, and is clean when balanced", () => {
    expect(computeCoverage([], { minParticipants: 10, minFieldShare: 0.3 }).warnings.map((w) => w.code)).toEqual(["too_few"]);
    const balanced = computeCoverage(
      [person("executive", false), person("senior_leader", false), person("manager", true), person("frontline", true)],
      { minParticipants: 4, minFieldShare: 0.3 },
    );
    expect(balanced.warnings).toEqual([]);
    expect(balanced.fieldShare).toBe(0.5);
  });
});

describe("launch rules", () => {
  const now = new Date("2027-01-01T12:00:00Z");
  it("passes a well-formed launch but never auto-approves while the engine is off", () => {
    const r = evaluateLaunchRules({ participants: 40, fieldShare: 0.5, start: new Date("2027-01-10T14:00:00Z"), end: new Date("2027-01-24T04:59:00Z"), now });
    expect(r.passed).toBe(true);
    expect(AUTO_APPROVAL_ENABLED).toBe(false);
    expect(r.autoApprove).toBe(false);
  });
  it("flags each failing rule", () => {
    const r = evaluateLaunchRules({ participants: 3, fieldShare: 0.1, start: new Date("2027-01-02T00:00:00Z"), end: new Date("2027-01-03T00:00:00Z"), now });
    expect(r.passed).toBe(false);
    expect(r.checks.filter((c) => !c.passed).map((c) => c.rule)).toEqual(["min_participants", "min_field_share", "min_lead_days", "window_length"]);
  });
});

describe("roster spreadsheet rows", () => {
  it("parses common role-level and corporate/field spellings", () => {
    expect(parseRoleLevel("Senior Leader")).toBe("senior_leader");
    expect(parseRoleLevel("front-line")).toBe("frontline");
    expect(parseRoleLevel("GM")).toBe("manager");
    expect(parseRoleLevel("wizard")).toBeNull();
    expect(parseIsField("Property")).toBe(true);
    expect(parseIsField("HQ")).toBe(false);
    expect(parseIsField("")).toBeNull();
  });

  it("guesses mappings and builds people, using defaults only for blank cells", () => {
    const headers = ["First Name", "Last Name", "Job Title", "E-mail", "Level", "Property", "Corporate/Field", "Report access"];
    const mapping = guessMapping(headers, ROSTER_GUESS);
    expect(mapping).toMatchObject({
      firstName: "First Name",
      lastName: "Last Name",
      title: "Job Title",
      email: "E-mail",
      roleLevel: "Level",
      location: "Property",
      isField: "Corporate/Field",
      canViewReport: "Report access",
    });
    const ok = rosterRowToPerson(
      { "First Name": "Maria", "Last Name": "Lopez", "Job Title": "GM", "E-mail": "Maria@Example.com ", Level: "", Property: "Austin", "Corporate/Field": "Field", "Report access": "yes" },
      mapping,
      2,
      { roleLevel: "manager" },
    );
    expect(ok).toMatchObject({ ok: true, person: { fullName: "Maria Lopez", email: "maria@example.com", roleLevel: "manager", isField: true, canViewReport: true } });

    const bad = rosterRowToPerson({ "First Name": "X", "E-mail": "nope", Level: "wizard", "Corporate/Field": "" }, mapping, 3);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(" | ")).toMatch(/title.*valid email|Unknown role level "wizard".*Corporate\/field is missing/i);
  });
});

describe("survey window dates (US Eastern)", () => {
  it("opens at 9:00 AM and closes at 11:59 PM Eastern, across DST", () => {
    expect(surveyOpensAt("2027-01-15").toISOString()).toBe("2027-01-15T14:00:00.000Z"); // EST
    expect(surveyOpensAt("2027-07-15").toISOString()).toBe("2027-07-15T13:00:00.000Z"); // EDT
    expect(surveyClosesAt("2027-07-15").toISOString()).toBe("2027-07-16T03:59:00.000Z");
    expect(toZonedDateInput("2027-07-16T03:59:00.000Z")).toBe("2027-07-15");
  });
});
