import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { TierEditor } from "./tier-editor";

export default async function TiersPage({ params }: PageProps<"/admin/associations/[id]/tiers">) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: tiers, error }, { count: enrolled }] = await Promise.all([
    supabase
      .from("pricing_tiers")
      .select("id, label, max_orgs, price_cents, currency")
      .eq("association_id", id)
      .order("sort_order"),
    supabase.from("organizations").select("id", { count: "exact", head: true }).eq("association_id", id),
  ]);
  if (error) throw new Error(error.message);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading">Pricing tiers</CardTitle>
        <CardDescription>
          Organizations are priced by the order they enroll in this association: the first ones fill tier 1,
          then tier 2, and so on. The last tier should normally be unlimited. {enrolled ?? 0} organizations
          enrolled so far.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <TierEditor
          associationId={id}
          enrolled={enrolled ?? 0}
          initial={(tiers ?? []).map((t) => ({
            id: t.id,
            label: t.label,
            maxOrgs: t.max_orgs,
            priceCents: t.price_cents,
            currency: t.currency,
          }))}
        />
      </CardContent>
    </Card>
  );
}
