"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, formValues, zodFieldErrors, type ActionState } from "@/lib/forms";
import { brandingSchema, parseBranding, settingsSchema, slugify } from "@/lib/associations/branding";
import { MEMBER_FIELDS, buildMemberRows, type MemberMapping } from "@/lib/associations/member-import";
import { MAX_SPREADSHEET_BYTES, parseSpreadsheet } from "@/lib/spreadsheet/parse";
import { validateTiers, type Tier } from "@/lib/pricing/tiers";
import { ensureAuthUser } from "@/lib/users";
import { sendEmail } from "@/lib/email/send";
import { logAudit } from "@/lib/audit";
import { recomputeAssociationAggregate } from "@/lib/aggregates/service";
import { env } from "@/lib/env";
import type { Json } from "@/lib/supabase/database.types";

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, numbers and single dashes only (e.g. ihg-oa).")
  .max(60);

// ---------------------------------------------------------------------------
// Create / update association
// ---------------------------------------------------------------------------
const createSchema = z.object({
  name: z.string().trim().min(2, "Name is required.").max(160),
  slug: z.string().trim().optional(),
  shortName: z.string().trim().max(40).optional(),
});

export async function createAssociation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireSuperAdmin();
  const values = formValues(formData);
  const parsed = createSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };

  const slugResult = slugSchema.safeParse(parsed.data.slug || slugify(parsed.data.name));
  if (!slugResult.success) return { fieldErrors: { slug: slugResult.error.issues[0].message }, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("associations")
    .insert({
      name: parsed.data.name,
      slug: slugResult.data,
      branding: brandingSchema.parse({ shortName: parsed.data.shortName ?? "" }),
      settings: settingsSchema.parse({}),
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { fieldErrors: { slug: "That sign-up link is already taken." }, values };
    return { error: dbErrorMessage(error), values };
  }
  revalidatePath("/admin/associations");
  redirect(`/admin/associations/${data.id}`);
}

const updateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2, "Name is required.").max(160),
  slug: slugSchema,
  is_active: z.enum(["on"]).optional(),
  shortName: z.string().trim().max(40).optional().default(""),
  primaryColor: z.string().trim(),
  accentColor: z.string().trim(),
  landingHeadline: z.string().trim().max(160).optional().default(""),
  landingBody: z.string().trim().max(2000).optional().default(""),
  minRespondentGroupSize: z.string(),
  minOrgGroupSize: z.string(),
  minFieldSharePct: z.string(),
  minParticipants: z.string(),
});

export async function updateAssociation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireSuperAdmin();
  const values = formValues(formData);
  const parsed = updateSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };
  const v = parsed.data;

  const supabase = await createClient();
  const { data: current, error: loadError } = await supabase
    .from("associations")
    .select("branding")
    .eq("id", v.id)
    .single();
  if (loadError) return { error: dbErrorMessage(loadError), values };

  const branding = brandingSchema.safeParse({
    ...parseBranding(current.branding),
    shortName: v.shortName,
    primaryColor: v.primaryColor,
    accentColor: v.accentColor,
    landingHeadline: v.landingHeadline,
    landingBody: v.landingBody,
  });
  if (!branding.success) return { fieldErrors: zodFieldErrors(branding.error), values };

  const settings = settingsSchema.safeParse({
    minRespondentGroupSize: v.minRespondentGroupSize,
    minOrgGroupSize: v.minOrgGroupSize,
    minFieldShare: Number(v.minFieldSharePct) / 100,
    minParticipants: v.minParticipants,
  });
  if (!settings.success) {
    const fe = zodFieldErrors(settings.error);
    if (fe.minFieldShare) fe.minFieldSharePct = "Enter a percentage from 0 to 100.";
    return { fieldErrors: fe, values };
  }

  const { error } = await supabase
    .from("associations")
    .update({
      name: v.name,
      slug: v.slug,
      is_active: v.is_active === "on",
      branding: branding.data,
      settings: settings.data,
    })
    .eq("id", v.id);
  if (error) {
    if (error.code === "23505") return { fieldErrors: { slug: "That sign-up link is already taken." }, values };
    return { error: dbErrorMessage(error), values };
  }
  revalidatePath(`/admin/associations/${v.id}`, "layout");
  return { ok: true, message: "Saved." };
}

// ---------------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------------
const LOGO_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/svg+xml": "svg",
  "image/webp": "webp",
};

export async function uploadLogo(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireSuperAdmin();
  const id = z.string().uuid().parse(formData.get("id"));
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image file." };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { error: "Logo must be PNG, JPG, SVG or WebP." };
  if (file.size > 2 * 1024 * 1024) return { error: "Logo must be under 2 MB." };

  const supabase = await createClient();
  const path = `${id}/logo-${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("branding")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) return { error: `Upload failed: ${upErr.message}` };
  const { data: pub } = supabase.storage.from("branding").getPublicUrl(path);

  const { data: current } = await supabase.from("associations").select("branding").eq("id", id).single();
  const branding = { ...parseBranding(current?.branding), logoUrl: pub.publicUrl };
  const { error } = await supabase.from("associations").update({ branding }).eq("id", id);
  if (error) return { error: dbErrorMessage(error) };
  revalidatePath(`/admin/associations/${id}`, "layout");
  return { ok: true, message: "Logo updated." };
}

export async function removeLogo(formData: FormData) {
  await requireSuperAdmin();
  const id = z.string().uuid().parse(formData.get("id"));
  const supabase = await createClient();
  const { data: current } = await supabase.from("associations").select("branding").eq("id", id).single();
  await supabase
    .from("associations")
    .update({ branding: { ...parseBranding(current?.branding), logoUrl: null } })
    .eq("id", id);
  revalidatePath(`/admin/associations/${id}`, "layout");
}

// ---------------------------------------------------------------------------
// Member database import (upload -> map columns -> import)
// ---------------------------------------------------------------------------
export async function uploadMemberFile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const associationId = z.string().uuid().parse(formData.get("associationId"));
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV or Excel file." };
  if (file.size > MAX_SPREADSHEET_BYTES) return { error: "File is larger than 10 MB." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  let headers: string[];
  let rowCount: number;
  try {
    const parsed = parseSpreadsheet(file.name, bytes);
    headers = parsed.headers;
    rowCount = parsed.rows.length;
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not read the file." };
  }
  if (headers.length === 0 || rowCount === 0) return { error: "The file has no data rows." };

  const supabase = await createClient();
  const importId = randomUUID();
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-120);
  const storagePath = `${associationId}/${importId}/${safeName}`;
  const { error: upErr } = await supabase.storage
    .from("member-imports")
    .upload(storagePath, bytes, { contentType: file.type || "application/octet-stream" });
  if (upErr) return { error: `Upload failed: ${upErr.message}` };

  const { error } = await supabase.from("association_member_imports").insert({
    id: importId,
    association_id: associationId,
    file_name: file.name,
    storage_path: storagePath,
    headers,
    row_count: rowCount,
    uploaded_by: user.id,
  });
  if (error) return { error: dbErrorMessage(error) };
  redirect(`/admin/associations/${associationId}/members/${importId}`);
}

export async function completeMemberImport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const importId = z.string().uuid().parse(formData.get("importId"));
  const mapping: MemberMapping = {};
  for (const key of Object.keys(MEMBER_FIELDS) as (keyof typeof MEMBER_FIELDS)[]) {
    const col = String(formData.get(`map_${key}`) ?? "");
    if (col) mapping[key] = col;
  }
  if (!mapping.org_name) return { error: "Choose the column that holds the organization name." };

  const supabase = await createClient();
  const { data: imp, error: impErr } = await supabase
    .from("association_member_imports")
    .select("id, association_id, storage_path, file_name, status, headers")
    .eq("id", importId)
    .single();
  if (impErr) return { error: dbErrorMessage(impErr) };
  if (imp.status !== "pending_mapping") return { error: "This import was already processed." };
  for (const col of Object.values(mapping)) {
    if (col && !imp.headers.includes(col)) return { error: `Unknown column "${col}".` };
  }

  const { data: blob, error: dlErr } = await supabase.storage.from("member-imports").download(imp.storage_path);
  if (dlErr || !blob) return { error: `Could not read the uploaded file: ${dlErr?.message}` };
  const { rows } = parseSpreadsheet(imp.file_name, new Uint8Array(await blob.arrayBuffer()));
  const { members, skipped } = buildMemberRows(rows, mapping);
  if (members.length === 0) return { error: "No rows had an organization name in the chosen column." };

  const fail = async (message: string): Promise<ActionState> => {
    await supabase.from("association_members").delete().eq("import_id", importId);
    await supabase.from("association_member_imports").update({ status: "failed", error: message }).eq("id", importId);
    return { error: message };
  };

  const CHUNK = 500;
  for (let i = 0; i < members.length; i += CHUNK) {
    const chunk = members.slice(i, i + CHUNK).map((m) => ({
      ...m,
      raw: m.raw,
      association_id: imp.association_id,
      import_id: importId,
    }));
    const { error } = await supabase.from("association_members").insert(chunk);
    if (error) return fail(`Import failed at row ${i + 1}: ${error.message}`);
  }

  // Swap the current list: supersede the previous completed import, then complete this one.
  const { error: supErr } = await supabase
    .from("association_member_imports")
    .update({ status: "superseded" })
    .eq("association_id", imp.association_id)
    .eq("status", "completed");
  if (supErr) return fail(`Could not replace the previous list: ${supErr.message}`);
  const { error: doneErr } = await supabase
    .from("association_member_imports")
    .update({
      status: "completed",
      column_mapping: mapping,
      row_count: members.length,
      skipped_count: skipped,
      completed_at: new Date().toISOString(),
    })
    .eq("id", importId);
  if (doneErr) return fail(`Could not finish the import: ${doneErr.message}`);

  await logAudit({
    actorUserId: user.id,
    action: "member_import.complete",
    entity: "association_member_imports",
    entityId: importId,
    associationId: imp.association_id,
    after: { members: members.length, skipped, mapping } as Json,
  });
  revalidatePath(`/admin/associations/${imp.association_id}`, "layout");
  redirect(`/admin/associations/${imp.association_id}/members?imported=${members.length}`);
}

export async function discardMemberImport(formData: FormData) {
  await requireSuperAdmin();
  const importId = z.string().uuid().parse(formData.get("importId"));
  const supabase = await createClient();
  const { data: imp } = await supabase
    .from("association_member_imports")
    .select("association_id, storage_path, status")
    .eq("id", importId)
    .single();
  if (!imp || imp.status !== "pending_mapping") redirect("/admin/associations");
  await supabase.storage.from("member-imports").remove([imp.storage_path]);
  await supabase.from("association_member_imports").delete().eq("id", importId);
  redirect(`/admin/associations/${imp.association_id}/members`);
}

// ---------------------------------------------------------------------------
// Pricing tiers
// ---------------------------------------------------------------------------
const tierInput = z.object({
  id: z.string().optional(),
  label: z.string(),
  maxOrgs: z.number().int().nullable(),
  priceCents: z.number().int(),
  currency: z.string().default("USD"),
});

export async function saveTiers(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireSuperAdmin();
  const associationId = z.string().uuid().parse(formData.get("associationId"));
  let tiers: Tier[];
  try {
    tiers = z.array(tierInput).parse(JSON.parse(String(formData.get("tiers") ?? "[]")));
  } catch {
    return { error: "Tier data was malformed. Reload and try again." };
  }
  const { errors } = validateTiers(tiers);
  if (errors.length) return { error: errors.join(" ") };

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_pricing_tiers", {
    p_association_id: associationId,
    p_tiers: tiers.map((t) => ({
      id: t.id ?? "",
      label: t.label.trim(),
      max_orgs: t.maxOrgs == null ? "" : String(t.maxOrgs),
      price_cents: t.priceCents,
      currency: t.currency.toUpperCase(),
    })),
  });
  if (error) {
    if (error.code === "23503") return { error: "A tier you removed is already assigned to enrolled organizations, so it can't be deleted." };
    return { error: dbErrorMessage(error) };
  }
  revalidatePath(`/admin/associations/${associationId}/tiers`);
  return { ok: true, message: "Pricing tiers saved." };
}

// ---------------------------------------------------------------------------
// Association admins
// ---------------------------------------------------------------------------
const inviteSchema = z.object({
  associationId: z.string().uuid(),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  fullName: z.string().trim().min(2, "Name is required.").max(120),
});

export async function inviteAssociationAdmin(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const values = formValues(formData);
  const parsed = inviteSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error), values };
  const { associationId, email, fullName } = parsed.data;

  const supabase = await createClient();
  const { data: assoc, error: aErr } = await supabase
    .from("associations")
    .select("name, branding")
    .eq("id", associationId)
    .single();
  if (aErr) return { error: dbErrorMessage(aErr), values };

  let userId: string;
  try {
    userId = await ensureAuthUser(email, fullName);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not create the user.", values };
  }

  const { error } = await supabase.from("memberships").insert({
    user_id: userId,
    role: "association_admin",
    association_id: associationId,
    created_by: user.id,
  });
  if (error) {
    if (error.code === "23505") return { error: `${email} is already an admin of this association.`, values };
    return { error: dbErrorMessage(error), values };
  }

  const branding = parseBranding(assoc.branding);
  await sendEmail({
    template: "association_admin_invite",
    to: email,
    subject: `You've been given access to the ${assoc.name} assessment portal`,
    associationId,
    createdBy: user.id,
    content: {
      heading: `Welcome, ${fullName.split(" ")[0]}`,
      paragraphs: [
        `DAIta Spark has given you association admin access for ${assoc.name}'s AI Leadership Assessment program.`,
        "From the association portal you can follow member enrollment, help verify sign-ups, and see anonymized aggregate results.",
        `Sign in any time with this email address (${email}). We'll email you a secure one-time link — no password needed.`,
      ],
      button: { label: "Sign in to the portal", url: `${env.siteUrl}/login?next=/association` },
      branding: { brandName: branding.shortName || assoc.name, primaryColor: branding.primaryColor, logoUrl: branding.logoUrl },
    },
  });

  revalidatePath(`/admin/associations/${associationId}/admins`);
  return { ok: true, message: `${fullName} now has association admin access. An invitation was recorded in the email outbox.` };
}

export async function removeAssociationAdmin(formData: FormData) {
  await requireSuperAdmin();
  const membershipId = z.string().uuid().parse(formData.get("membershipId"));
  const associationId = z.string().uuid().parse(formData.get("associationId"));
  const supabase = await createClient();
  await supabase
    .from("memberships")
    .delete()
    .eq("id", membershipId)
    .eq("role", "association_admin")
    .eq("association_id", associationId);
  revalidatePath(`/admin/associations/${associationId}/admins`);
}


export async function recomputeAggregate(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireSuperAdmin();
  const id = z.string().uuid().parse(formData.get("associationId"));
  try {
    const c = await recomputeAssociationAggregate(id, user.id);
    revalidatePath(`/admin/associations/${id}/results`);
    return { ok: true, message: `Recomputed from ${c.orgCount} organizations (${c.respondentCount} respondents).` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
