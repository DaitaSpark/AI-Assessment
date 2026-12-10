/**
 * Shape of a generated report (stored in reports.content). Pure data — the
 * logic that produces it lives in the server-only `lib/methodology` module.
 */
export type ReportGroup = { key: string; label: string; n: number | null; score: number | null; suppressed: boolean };

export type ReportContent = {
  version: 1;
  methodologyVersion: string;
  placeholder: boolean;
  generatedAt: string;
  orgName: string;
  associationName: string;
  window: { start: string | null; end: string | null };
  minGroupSize: number;
  participation: { invited: number; completed: number; responseRate: number };
  overall: { score: number | null; band: string | null };
  sections: { key: string; title: string; score: number | null; distribution: number[] }[];
  breakdowns: { dimension: "role_level" | "workplace" | "location"; title: string; groups: ReportGroup[] }[];
  choices: { questionId: string; prompt: string; options: { label: string; pct: number }[] }[];
  comments: string[];
  notes: string[];
};

/** Association-level aggregate (stored in association_aggregates.content). */
export type AggregateContent = {
  version: 1;
  methodologyVersion: string;
  placeholder: boolean;
  computedAt: string;
  associationName: string;
  orgCount: number;
  respondentCount: number;
  avgResponseRate: number;
  minOrgGroupSize: number;
  minRespondentGroupSize: number;
  overall: { score: number | null; band: string | null };
  sections: { key: string; title: string; score: number | null }[];
  breakdowns: {
    dimension: "role_level" | "workplace";
    title: string;
    groups: { key: string; label: string; orgs: number | null; n: number | null; score: number | null }[];
  }[];
  choices: { questionId: string; prompt: string; options: { label: string; pct: number }[] }[];
  notes: string[];
};
