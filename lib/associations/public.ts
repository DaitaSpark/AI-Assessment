import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseBranding } from "./branding";

/**
 * Public (unauthenticated) view of an association for /join/[slug].
 * Anonymous users have no table access, so this reads with the service role
 * and returns ONLY public-safe fields.
 */
export const getPublicAssociation = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const db = createAdminClient();
  const { data } = await db
    .from("associations")
    .select("id, name, slug, is_active, branding")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return null;
  return { id: data.id, name: data.name, slug: data.slug, isActive: data.is_active, branding: parseBranding(data.branding) };
});
