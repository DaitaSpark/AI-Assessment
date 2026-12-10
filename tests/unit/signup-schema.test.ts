import { describe, expect, it } from "vitest";
import { signupSchema } from "@/lib/signups/schema";

const base = {
  orgName: "Summit Hotel Partners, Inc",
  submitterName: "James Lee",
  submitterTitle: "Director",
  submitterEmail: "James@Example.com",
};

describe("signupSchema", () => {
  it("treats a missing checkbox as 'someone else is the point person'", () => {
    const r = signupSchema.safeParse({ ...base, pointPersonName: "Jordan Point", pointPersonEmail: "jp@example.com" });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ pointPersonIsSubmitter: false, pointPersonName: "Jordan Point", pointPersonEmail: "jp@example.com" });
  });

  it("copies the submitter into the point person when the box is checked", () => {
    const r = signupSchema.safeParse({ ...base, pointPersonIsSubmitter: "on" });
    expect(r.data).toMatchObject({ pointPersonIsSubmitter: true, pointPersonName: "James Lee", pointPersonEmail: "james@example.com" });
  });

  it("requires point person details when the box is unchecked", () => {
    const r = signupSchema.safeParse(base);
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["pointPersonEmail", "pointPersonName"]);
  });
});
