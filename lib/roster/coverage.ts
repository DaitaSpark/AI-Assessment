import { ROLE_LEVELS, ROLE_LEVEL_LABELS, type RoleLevel } from "./schema";

export type CoveragePerson = {
  role_level: RoleLevel;
  location: string;
  is_field: boolean;
  is_participant: boolean;
};

export type CoverageThresholds = { minParticipants: number; minFieldShare: number };

export type CoverageWarning = { code: "too_few" | "thin_field" | "no_frontline" | "no_executive"; message: string };

export type Coverage = {
  participants: number;
  field: number;
  corporate: number;
  fieldShare: number;
  byRoleLevel: { level: RoleLevel; label: string; count: number }[];
  byLocation: { location: string; count: number; field: number }[];
  warnings: CoverageWarning[];
};

/** Representation coverage for the roster widget (§3C.12, §7). Counts survey participants only. */
export function computeCoverage(people: CoveragePerson[], t: CoverageThresholds): Coverage {
  const ps = people.filter((p) => p.is_participant);
  const field = ps.filter((p) => p.is_field).length;
  const participants = ps.length;
  const fieldShare = participants ? field / participants : 0;

  const byRoleLevel = ROLE_LEVELS.map((level) => ({
    level,
    label: ROLE_LEVEL_LABELS[level],
    count: ps.filter((p) => p.role_level === level).length,
  }));

  const loc = new Map<string, { count: number; field: number }>();
  for (const p of ps) {
    const key = p.location.trim() || "Unspecified";
    const e = loc.get(key) ?? { count: 0, field: 0 };
    e.count++;
    if (p.is_field) e.field++;
    loc.set(key, e);
  }
  const byLocation = [...loc.entries()]
    .map(([location, v]) => ({ location, ...v }))
    .sort((a, b) => b.count - a.count || a.location.localeCompare(b.location));

  const warnings: CoverageWarning[] = [];
  if (participants < t.minParticipants) {
    warnings.push({
      code: "too_few",
      message: `Add at least ${t.minParticipants - participants} more ${t.minParticipants - participants === 1 ? "person" : "people"} — we recommend ${t.minParticipants} or more participants.`,
    });
  }
  if (participants > 0 && fieldShare < t.minFieldShare) {
    warnings.push({
      code: "thin_field",
      message: `Field representation is thin: ${Math.round(fieldShare * 100)}% of participants work in the field (aim for at least ${Math.round(t.minFieldShare * 100)}%). Property-level voices are essential to the assessment.`,
    });
  }
  if (participants > 0 && byRoleLevel.find((r) => r.level === "frontline")!.count === 0) {
    warnings.push({ code: "no_frontline", message: "No frontline staff yet — include some for a complete picture." });
  }
  if (participants > 0 && byRoleLevel.find((r) => r.level === "executive")!.count === 0) {
    warnings.push({ code: "no_executive", message: "No executives yet — include your leadership team." });
  }

  return { participants, field, corporate: participants - field, fieldShare, byRoleLevel, byLocation, warnings };
}
