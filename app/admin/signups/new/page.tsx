import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { OnBehalfForm } from "./form";

export const metadata: Metadata = { title: "New sign-up" };

export default async function NewSignupPage() {
  const supabase = await createClient();
  const { data: associations } = await supabase.from("associations").select("id, name").eq("is_active", true).order("name");
  return (
    <>
      <PageHeader
        title="Enter a sign-up on behalf of an organization"
        description="Runs the same verification, duplicate check and tier assignment as the public sign-up page."
      />
      <Card className="max-w-3xl">
        <CardContent>
          <OnBehalfForm associations={associations ?? []} />
        </CardContent>
      </Card>
    </>
  );
}
