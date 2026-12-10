import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { NewAssociationForm } from "./form";

export const metadata: Metadata = { title: "New association" };

export default function NewAssociationPage() {
  return (
    <>
      <PageHeader
        title="New association"
        description="After creating it you can add branding, upload the member database, set pricing tiers and invite association admins."
      />
      <Card className="max-w-2xl">
        <CardContent>
          <NewAssociationForm />
        </CardContent>
      </Card>
    </>
  );
}
