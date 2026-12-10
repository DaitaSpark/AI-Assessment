/**
 * Survey instrument (the questions participants see).
 *
 * ⚠ PLACEHOLDER INSTRUMENT — the real survey questions are owner-supplied
 * (AGENTS.md §12, "still genuinely open"). These sample questions only exist
 * so the survey engine can be built and tested end to end. Replace this file's
 * QUESTIONS (and bump INSTRUMENT_VERSION) when the real instrument arrives.
 *
 * Question text is safe to send to the browser (participants see it anyway).
 * Scoring and how answers roll up into the report are NOT here: they live in
 * the server-only `lib/methodology` module.
 */
export const INSTRUMENT_VERSION = "placeholder-v1";
export const INSTRUMENT_IS_PLACEHOLDER = true;

export type LikertQuestion = {
  id: string;
  type: "likert";
  section: string;
  prompt: string;
  required: boolean;
};
export type ChoiceQuestion = {
  id: string;
  type: "choice";
  section: string;
  prompt: string;
  options: { value: string; label: string }[];
  required: boolean;
};
export type TextQuestion = {
  id: string;
  type: "text";
  section: string;
  prompt: string;
  required: boolean;
  maxLength: number;
};
export type Question = LikertQuestion | ChoiceQuestion | TextQuestion;

export const LIKERT_OPTIONS = [
  { value: 1, label: "Strongly disagree" },
  { value: 2, label: "Disagree" },
  { value: 3, label: "Neutral" },
  { value: 4, label: "Agree" },
  { value: 5, label: "Strongly agree" },
] as const;

export const QUESTIONS: Question[] = [
  { id: "q1", type: "likert", section: "Sample section A", prompt: "[Sample question] Our leadership has a clear point of view on how AI fits our business.", required: true },
  { id: "q2", type: "likert", section: "Sample section A", prompt: "[Sample question] I understand how AI could change my own day-to-day work.", required: true },
  { id: "q3", type: "likert", section: "Sample section B", prompt: "[Sample question] We have the data and tools we need to try AI safely.", required: true },
  { id: "q4", type: "likert", section: "Sample section B", prompt: "[Sample question] I know where to go with questions about using AI at work.", required: true },
  {
    id: "q5",
    type: "choice",
    section: "Sample section C",
    prompt: "[Sample question] How often do you use AI tools for work today?",
    options: [
      { value: "never", label: "Never" },
      { value: "monthly", label: "A few times a month" },
      { value: "weekly", label: "Weekly" },
      { value: "daily", label: "Daily" },
    ],
    required: true,
  },
  { id: "q6", type: "likert", section: "Sample section C", prompt: "[Sample question] People here are encouraged to experiment with new ways of working.", required: true },
  { id: "q7", type: "text", section: "Your thoughts", prompt: "[Sample question] Anything else you'd like leadership to know? (optional)", required: false, maxLength: 2000 },
];

export type Answers = Record<string, number | string>;

/** Validate a (partial) set of answers against the instrument. Unknown keys are dropped. */
export function cleanAnswers(input: unknown): Answers {
  const out: Answers = {};
  if (!input || typeof input !== "object") return out;
  const raw = input as Record<string, unknown>;
  for (const q of QUESTIONS) {
    const v = raw[q.id];
    if (v === undefined || v === null || v === "") continue;
    if (q.type === "likert") {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n <= 5) out[q.id] = n;
    } else if (q.type === "choice") {
      if (q.options.some((o) => o.value === v)) out[q.id] = String(v);
    } else {
      const s = String(v).trim().slice(0, q.maxLength);
      if (s) out[q.id] = s;
    }
  }
  return out;
}

export function missingRequired(answers: Answers): string[] {
  return QUESTIONS.filter((q) => q.required && answers[q.id] === undefined).map((q) => q.id);
}
