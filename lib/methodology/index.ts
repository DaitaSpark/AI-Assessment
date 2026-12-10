import "server-only";
import { randomInt } from "node:crypto";
import { QUESTIONS, type Answers } from "@/lib/survey/instrument";
import { ROLE_LEVEL_LABELS, type RoleLevel } from "@/lib/roster/schema";
import type { AggregateContent, ReportContent, ReportGroup } from "@/lib/report/types";

/**
 * Assessment methodology (scoring + report derivation).
 *
 * CONFIDENTIAL / potentially patentable (AGENTS.md §1, §10). This module:
 *   - must only ever be imported from server code (enforced by "server-only");
 *   - must never be shipped to the browser or exposed via a public API.
 *
 * ⚠ PLACEHOLDER SCORING — the real scoring methodology is owner-supplied
 * (AGENTS.md §12). The placeholder maps each 1–5 agreement answer to 0–100,
 * averages per section and overall, and labels four illustrative bands. It
 * exists only so the report pipeline can be built and tested end to end.
 */
export const METHODOLOGY_VERSION = "placeholder-0";
export const METHODOLOGY_IS_PLACEHOLDER = true;

export type ScoredResponse = {
  answers: Answers;
  role_level: RoleLevel | null;
  is_field: boolean | null;
  location: string | null;
};

type Input = {
  orgName: string;
  associationName: string;
  window: { start: string | null; end: string | null };
  invited: number;
  responses: ScoredResponse[];
  minGroupSize: number;
  now?: Date;
};

const likertQs = QUESTIONS.filter((q) => q.type === "likert");
const sections = [...new Set(likertQs.map((q) => q.section))];

const toScore = (v: number) => ((v - 1) / 4) * 100;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x: number | null) => (x === null ? null : Math.round(x));

function respondentScore(r: ScoredResponse): number | null {
  const per = sections.map((s) =>
    mean(likertQs.filter((q) => q.section === s && typeof r.answers[q.id] === "number").map((q) => toScore(r.answers[q.id] as number))),
  );
  return mean(per.filter((x): x is number => x !== null));
}

function band(score: number | null): string | null {
  if (score === null) return null;
  if (score < 40) return "Emerging (placeholder band)";
  if (score < 60) return "Developing (placeholder band)";
  if (score < 80) return "Established (placeholder band)";
  return "Leading (placeholder band)";
}

/** Group respondents; groups below k are merged into "Other groups" and hidden if still below k. */
function breakdown(responses: ScoredResponse[], keyOf: (r: ScoredResponse) => string, labelOf: (k: string) => string, k: number): ReportGroup[] {
  const groups = new Map<string, ScoredResponse[]>();
  for (const r of responses) {
    const key = keyOf(r);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const big: ReportGroup[] = [];
  const small: ScoredResponse[] = [];
  for (const [key, rs] of groups) {
    if (rs.length >= k) {
      big.push({ key, label: labelOf(key), n: rs.length, score: round(mean(rs.map(respondentScore).filter((x): x is number => x !== null))), suppressed: false });
    } else small.push(...rs);
  }
  big.sort((a, b) => (b.n ?? 0) - (a.n ?? 0));
  if (small.length) {
    big.push(
      small.length >= k
        ? { key: "other", label: "Other groups", n: small.length, score: round(mean(small.map(respondentScore).filter((x): x is number => x !== null))), suppressed: true }
        : { key: "other", label: "Other groups", n: null, score: null, suppressed: true },
    );
  }
  return big;
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function generateReportContent(input: Input): ReportContent {
  const k = input.minGroupSize;
  const rs = input.responses;
  const n = rs.length;
  const notes: string[] = [
    "PLACEHOLDER: questions and scoring are samples until the final methodology is supplied.",
  ];
  if (n < k) notes.push(`Only ${n} ${n === 1 ? "response" : "responses"} — fewer than ${k}, so no breakdowns are shown.`);

  const sectionResults = sections.map((s) => {
    const qs = likertQs.filter((q) => q.section === s);
    const values = rs.flatMap((r) => qs.map((q) => r.answers[q.id]).filter((v): v is number => typeof v === "number"));
    const distribution = [1, 2, 3, 4, 5].map((v) => (values.length ? Math.round((values.filter((x) => x === v).length / values.length) * 100) : 0));
    return { key: s.toLowerCase().replace(/\W+/g, "-"), title: s, score: round(mean(values.map(toScore))), distribution };
  });
  const overall = round(mean(rs.map(respondentScore).filter((x): x is number => x !== null)));

  const breakdowns: ReportContent["breakdowns"] =
    n < k
      ? []
      : [
          { dimension: "role_level", title: "By role level", groups: breakdown(rs, (r) => r.role_level ?? "unknown", (key) => ROLE_LEVEL_LABELS[key as RoleLevel] ?? "Not specified", k) },
          { dimension: "workplace", title: "Corporate vs. field", groups: breakdown(rs, (r) => (r.is_field ? "field" : "corporate"), (key) => (key === "field" ? "Field / property" : "Corporate"), k) },
          { dimension: "location", title: "By location", groups: breakdown(rs, (r) => r.location?.trim() || "Unspecified", (key) => key, k) },
        ];

  const choices = QUESTIONS.filter((q) => q.type === "choice").map((q) => {
    const vals = rs.map((r) => r.answers[q.id]).filter((v) => v !== undefined);
    return {
      questionId: q.id,
      prompt: q.prompt,
      options: q.options.map((o) => ({ label: o.label, pct: vals.length ? Math.round((vals.filter((v) => v === o.value).length / vals.length) * 100) : 0 })),
    };
  });

  const comments =
    n >= k
      ? shuffle(QUESTIONS.filter((q) => q.type === "text").flatMap((q) => rs.map((r) => r.answers[q.id]).filter((v): v is string => typeof v === "string" && v.trim() !== "")))
      : [];

  return {
    version: 1,
    methodologyVersion: METHODOLOGY_VERSION,
    placeholder: METHODOLOGY_IS_PLACEHOLDER,
    generatedAt: (input.now ?? new Date()).toISOString(),
    orgName: input.orgName,
    associationName: input.associationName,
    window: input.window,
    minGroupSize: k,
    participation: { invited: input.invited, completed: n, responseRate: input.invited ? Math.round((n / input.invited) * 100) : 0 },
    overall: { score: n ? overall : null, band: n ? band(overall) : null },
    sections: sectionResults,
    breakdowns,
    choices,
    comments,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Association aggregates (§8). Each organization counts equally toward the
// headline scores; pooled breakdowns need at least kOrg contributing
// organizations AND kResp respondents per group. No comments, no locations
// (locations identify organizations), no per-organization values.
// ---------------------------------------------------------------------------
export type AggregateOrgInput = { invited: number; responses: ScoredResponse[] };

export function generateAggregateContent(input: {
  associationName: string;
  orgs: AggregateOrgInput[];
  minOrgGroupSize: number;
  minRespondentGroupSize: number;
  now?: Date;
}): AggregateContent {
  const kOrg = input.minOrgGroupSize;
  const kResp = input.minRespondentGroupSize;
  const orgs = input.orgs.filter((o) => o.responses.length > 0);

  const orgOverall = orgs.map((o) => mean(o.responses.map(respondentScore).filter((x): x is number => x !== null))).filter((x): x is number => x !== null);
  const overall = round(mean(orgOverall));

  const sectionScores = sections.map((s) => {
    const qs = likertQs.filter((q) => q.section === s);
    const perOrg = orgs
      .map((o) => mean(o.responses.flatMap((r) => qs.map((q) => r.answers[q.id]).filter((v): v is number => typeof v === "number")).map(toScore)))
      .filter((x): x is number => x !== null);
    return { key: s.toLowerCase().replace(/\W+/g, "-"), title: s, score: round(mean(perOrg)) };
  });

  const pooled = (keyOf: (r: ScoredResponse) => string, labelOf: (k: string) => string) => {
    const groups = new Map<string, { orgs: Set<number>; rs: ScoredResponse[] }>();
    orgs.forEach((o, i) =>
      o.responses.forEach((r) => {
        const k = keyOf(r);
        const g = groups.get(k) ?? { orgs: new Set<number>(), rs: [] };
        g.orgs.add(i);
        g.rs.push(r);
        groups.set(k, g);
      }),
    );
    const out: AggregateContent["breakdowns"][number]["groups"] = [];
    let hidden = 0;
    for (const [key, g] of groups) {
      if (g.orgs.size >= kOrg && g.rs.length >= kResp) {
        out.push({ key, label: labelOf(key), orgs: g.orgs.size, n: g.rs.length, score: round(mean(g.rs.map(respondentScore).filter((x): x is number => x !== null))) });
      } else hidden++;
    }
    out.sort((a, b) => (b.n ?? 0) - (a.n ?? 0));
    if (hidden) out.push({ key: "hidden", label: `${hidden} smaller ${hidden === 1 ? "group" : "groups"} not shown`, orgs: null, n: null, score: null });
    return out;
  };

  const all = orgs.flatMap((o) => o.responses);
  const choices = QUESTIONS.filter((q) => q.type === "choice").map((q) => {
    const vals = all.map((r) => r.answers[q.id]).filter((v) => v !== undefined);
    return {
      questionId: q.id,
      prompt: q.prompt,
      options: q.options.map((o) => ({ label: o.label, pct: vals.length ? Math.round((vals.filter((v) => v === o.value).length / vals.length) * 100) : 0 })),
    };
  });

  const rates = input.orgs.filter((o) => o.invited > 0).map((o) => o.responses.length / o.invited);
  return {
    version: 1,
    methodologyVersion: METHODOLOGY_VERSION,
    placeholder: METHODOLOGY_IS_PLACEHOLDER,
    computedAt: (input.now ?? new Date()).toISOString(),
    associationName: input.associationName,
    orgCount: orgs.length,
    respondentCount: all.length,
    avgResponseRate: rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 100) : 0,
    minOrgGroupSize: kOrg,
    minRespondentGroupSize: kResp,
    overall: { score: orgs.length ? overall : null, band: orgs.length ? band(overall) : null },
    sections: sectionScores,
    breakdowns: [
      { dimension: "role_level", title: "By role level", groups: pooled((r) => r.role_level ?? "unknown", (k) => ROLE_LEVEL_LABELS[k as RoleLevel] ?? "Not specified") },
      { dimension: "workplace", title: "Corporate vs. field", groups: pooled((r) => (r.is_field ? "field" : "corporate"), (k) => (k === "field" ? "Field / property" : "Corporate")) },
    ],
    choices,
    notes: [
      "PLACEHOLDER: questions and scoring are samples until the final methodology is supplied.",
      `Each organization counts equally. Results include only organizations whose reports have been released, and appear only when at least ${kOrg} organizations are included.`,
    ],
  };
}
