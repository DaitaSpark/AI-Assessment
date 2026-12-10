import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../lib/supabase/database.types";
import { parseSpreadsheet, guessMapping } from "../lib/spreadsheet/parse";
import { MEMBER_GUESSES, buildMemberRows } from "../lib/associations/member-import";
import { normalizeMemberId, normalizeOrgName } from "../lib/matching/normalize";
import { DEMO_ORGANIZATION } from "../lib/demo/demo-data";

export type SeedContext = {
  associationId: string;
  organizationId: string;
  userIds: Record<string, string>;
};

type Db = SupabaseClient<Database>;

function check(step: string, error: { message: string } | null) {
  if (error) throw new Error(`${step}: ${error.message}`);
}

/** Phase 2: pricing tiers + member database for IHG OA. */
async function seedAssociationSetup(db: Db, ctx: SeedContext) {
  const { count: tierCount } = await db
    .from("pricing_tiers")
    .select("id", { count: "exact", head: true })
    .eq("association_id", ctx.associationId);
  if (!tierCount) {
    const { error } = await db.from("pricing_tiers").insert([
      { association_id: ctx.associationId, sort_order: 1, label: "Founding members", max_orgs: 25, price_cents: 0 },
      { association_id: ctx.associationId, sort_order: 2, label: "Early adopters", max_orgs: 75, price_cents: 150000 },
      { association_id: ctx.associationId, sort_order: 3, label: "Standard", max_orgs: null, price_cents: 300000 },
    ]);
    check("insert tiers", error);
    console.log("  ✓ pricing tiers (25 free, next 75 at $1,500, then $3,000)");
  }

  const { data: current } = await db
    .from("association_member_imports")
    .select("id")
    .eq("association_id", ctx.associationId)
    .eq("status", "completed")
    .maybeSingle();
  if (!current) {
    const fileName = "ihg-oa-members.csv";
    const bytes = readFileSync(`supabase/seed-data/${fileName}`);
    const { headers, rows } = parseSpreadsheet(fileName, bytes);
    const mapping = guessMapping(headers, MEMBER_GUESSES);
    const { members, skipped } = buildMemberRows(rows, mapping);
    const importId = randomUUID();
    const storagePath = `${ctx.associationId}/${importId}/${fileName}`;
    const { error: upErr } = await db.storage
      .from("member-imports")
      .upload(storagePath, bytes, { contentType: "text/csv" });
    check("upload member csv", upErr);
    const { error: impErr } = await db.from("association_member_imports").insert({
      id: importId,
      association_id: ctx.associationId,
      file_name: fileName,
      storage_path: storagePath,
      headers,
      row_count: members.length,
      skipped_count: skipped,
      column_mapping: mapping as Json,
      status: "pending_mapping",
    });
    check("insert import", impErr);
    const { error: memErr } = await db.from("association_members").insert(
      members.map((m) => ({ ...m, association_id: ctx.associationId, import_id: importId })),
    );
    check("insert members", memErr);
    const { error: doneErr } = await db
      .from("association_member_imports")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", importId);
    check("complete import", doneErr);
    console.log(`  ✓ member database (${members.length} members; mapping ${JSON.stringify(mapping)})`);
  }
}

/** Phase 3: enrollment details for the seeded org (duplicate detection, tier, payment). */
async function seedEnrollment(db: Db, ctx: SeedContext) {
  const { data: tier } = await db
    .from("pricing_tiers")
    .select("id, price_cents, currency")
    .eq("association_id", ctx.associationId)
    .eq("sort_order", 1)
    .single();
  const { error } = await db
    .from("organizations")
    .update({
      normalized_name: normalizeOrgName(DEMO_ORGANIZATION.name),
      member_ref: normalizeMemberId(DEMO_ORGANIZATION.memberRef),
      primary_email_domain: "rmg.com",
      tier_id: tier?.id ?? null,
      amount_due_cents: tier?.price_cents ?? 0,
      currency: tier?.currency ?? "USD",
      payment_status: "not_required",
      status: "active",
      point_person_name: "Tom Stevens",
      point_person_title: "VP Operations",
      point_person_email: "tom.stevens@rmg.com",
    })
    .eq("id", ctx.organizationId);
  check("update org enrollment", error);
  console.log("  ✓ enrollment details for Richardson Management Group (#1, Founding tier)");
}

/** Seed steps added by later phases. */
export async function seedLaterPhases(db: Db, ctx: SeedContext): Promise<void> {
  await seedAssociationSetup(db, ctx);
  await seedEnrollment(db, ctx);
}
