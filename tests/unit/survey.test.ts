import { describe, expect, it } from "vitest";
import { reminderSchedule, remindersDue } from "@/lib/survey/schedule";
import { cleanAnswers, missingRequired, QUESTIONS } from "@/lib/survey/instrument";

const d = (s: string) => new Date(s);

describe("reminder schedule", () => {
  it("day 3, day 7 and 2 days before close, in order", () => {
    const s = reminderSchedule(d("2027-03-01T14:00:00Z"), d("2027-03-15T04:59:00Z"), [3, 7], 2);
    expect(s.map((x) => x.toISOString())).toEqual(["2027-03-04T14:00:00.000Z", "2027-03-08T14:00:00.000Z", "2027-03-13T04:59:00.000Z"]);
    expect(remindersDue(s, d("2027-03-01T15:00:00Z"))).toBe(0);
    expect(remindersDue(s, d("2027-03-05T00:00:00Z"))).toBe(1);
    expect(remindersDue(s, d("2027-03-14T00:00:00Z"))).toBe(3);
  });

  it("drops reminders outside a short window and merges ones that coincide", () => {
    const s = reminderSchedule(d("2027-03-01T14:00:00Z"), d("2027-03-06T14:00:00Z"), [3, 7], 2);
    // day 3 (Mar 4 14:00) and close-2 (Mar 4 14:00) coincide; day 7 is after close
    expect(s.map((x) => x.toISOString())).toEqual(["2027-03-04T14:00:00.000Z"]);
  });
});

describe("answer validation", () => {
  it("keeps only valid answers for known questions", () => {
    const a = cleanAnswers({ q1: 5, q2: "3", q3: 9, q5: "weekly", q6: 2.5, q7: "  Hello  ", hack: "x", q4: null });
    expect(a).toEqual({ q1: 5, q2: 3, q5: "weekly", q7: "Hello" });
    expect(missingRequired(a)).toEqual(["q3", "q4", "q6"]);
  });
  it("the placeholder instrument is clearly labeled", () => {
    expect(QUESTIONS.every((q) => q.prompt.startsWith("[Sample question]"))).toBe(true);
  });
});
