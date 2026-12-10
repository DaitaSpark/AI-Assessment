import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parseBranding, parseSettings } from "@/lib/associations/branding";

export const getAssociation = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("associations")
    .select("id, name, slug, is_active, branding, settings, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  return { ...data, branding: parseBranding(data.branding), settings: parseSettings(data.settings) };
});
