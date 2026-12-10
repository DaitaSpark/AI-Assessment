import { afterEach, describe, expect, it } from "vitest";
import { deliveryDecision } from "@/lib/email/send";
import { renderEmail } from "@/lib/email/render";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("email delivery decision", () => {
  it("never delivers without a provider key", () => {
    delete process.env.RESEND_API_KEY;
    expect(deliveryDecision("jeff.eckard@daitaspark.com").deliver).toBe(false);
  });
  it("safe mode only delivers to the allowlist (default daitaspark.com)", () => {
    process.env.RESEND_API_KEY = "re_test";
    delete process.env.EMAIL_SAFE_MODE;
    delete process.env.EMAIL_ALLOWLIST;
    expect(deliveryDecision("jeff.eckard@daitaspark.com").deliver).toBe(true);
    expect(deliveryDecision("tom.stevens@rmg.com").deliver).toBe(false);
  });
  it("delivers to anyone when safe mode is off", () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.EMAIL_SAFE_MODE = "false";
    expect(deliveryDecision("tom.stevens@rmg.com").deliver).toBe(true);
  });
});

describe("renderEmail", () => {
  it("escapes user-provided content", () => {
    const { html, text } = renderEmail({
      heading: "Hi <script>",
      paragraphs: ['Org "A&B"'],
      button: { label: "Go", url: "https://x.test/?a=1&b=2" },
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("Hi &lt;script&gt;");
    expect(html).toContain("Org &quot;A&amp;B&quot;");
    expect(text).toContain("Go: https://x.test/?a=1&b=2");
  });
  it("ignores unsafe branding colors", () => {
    const { html } = renderEmail({
      heading: "x",
      paragraphs: [],
      button: { label: "b", url: "https://x.test" },
      branding: { primaryColor: "red;background:url(evil)" },
    });
    expect(html).not.toContain("evil");
  });
});
