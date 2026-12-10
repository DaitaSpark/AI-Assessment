import { describe, expect, it } from "vitest";
import { emailDomain, normalizeMemberId, normalizeOrgName, orgDomain } from "@/lib/matching/normalize";

describe("normalizeOrgName", () => {
  it.each([
    ["Richardson Management Group", "richardson management"],
    ["Richardson Management Group, LLC", "richardson management"],
    ["RICHARDSON MANAGEMENT GRP.", "richardson management"],
    ["The Richardson Management Group Inc.", "richardson management"],
    ["Smith & Jones Hospitality", "smith and jones hospitality"],
    ["Smith and Jones Hospitality, L.L.C.", "smith and jones hospitality"],
    ["O'Brien Hotels", "obrien hotels"],
    ["Café Résidence Holdings LP", "cafe residence"],
    ["  Peachtree   Hotel   Group  ", "peachtree hotel"],
    ["Group", "group"], // never normalize to empty
    ["", ""],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeOrgName(input)).toBe(expected);
  });

  it("treats spelling variants of the same org as equal", () => {
    expect(normalizeOrgName("Acme Hotels, Inc.")).toBe(normalizeOrgName("ACME HOTELS INCORPORATED"));
  });
});

describe("domains", () => {
  it("extracts email domains", () => {
    expect(emailDomain("Tom.Stevens@RMG.com")).toBe("rmg.com");
    expect(emailDomain("nope")).toBeNull();
  });
  it("orgDomain ignores free mail and accepts websites", () => {
    expect(orgDomain("tom@gmail.com")).toBeNull();
    expect(orgDomain("tom@rmg.com")).toBe("rmg.com");
    expect(orgDomain("https://www.rmg.com/about")).toBe("rmg.com");
    expect(orgDomain("not a domain")).toBeNull();
  });
  it("normalizes member ids", () => {
    expect(normalizeMemberId(" IHGOA-10427 ")).toBe("ihgoa-10427");
    expect(normalizeMemberId("")).toBeNull();
  });
});
