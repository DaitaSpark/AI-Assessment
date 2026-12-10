import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";

const hex = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color like #1f3a68");

export const brandingSchema = z.object({
  shortName: z.string().trim().max(40).optional().default(""),
  logoUrl: z.string().url().nullable().optional().default(null),
  primaryColor: hex.optional().default("#7932dc"),
  accentColor: hex.optional().default("#d72abf"),
  landingHeadline: z.string().trim().max(160).optional().default(""),
  landingBody: z.string().trim().max(2000).optional().default(""),
});
export type Branding = z.infer<typeof brandingSchema>;

export const settingsSchema = z.object({
  /** k-anonymity for in-org breakdowns (§8) */
  minRespondentGroupSize: z.coerce.number().int().min(3).max(50).default(5),
  /** k-anonymity for association aggregates (§8) */
  minOrgGroupSize: z.coerce.number().int().min(3).max(50).default(5),
  /** roster coverage warning threshold: min share of field staff (§7, §3C.12) */
  minFieldShare: z.coerce.number().min(0).max(1).default(0.3),
  /** roster coverage warning: minimum total participants */
  minParticipants: z.coerce.number().int().min(1).max(10000).default(10),
});
export type AssociationSettings = z.infer<typeof settingsSchema>;

export function parseBranding(value: Json | null | undefined): Branding {
  const r = brandingSchema.safeParse(value ?? {});
  return r.success ? r.data : brandingSchema.parse({});
}

export function parseSettings(value: Json | null | undefined): AssociationSettings {
  const r = settingsSchema.safeParse(value ?? {});
  return r.success ? r.data : settingsSchema.parse({});
}

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
