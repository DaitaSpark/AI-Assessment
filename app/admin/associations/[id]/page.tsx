import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAssociation } from "./data";
import { DetailsForm, LogoForm } from "./forms";
import { removeLogo } from "../actions";

export default async function AssociationDetailsPage({ params }: PageProps<"/admin/associations/[id]">) {
  const { id } = await params;
  const a = await getAssociation(id);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading">Details, landing page & privacy settings</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailsForm
            association={{
              id: a.id,
              name: a.name,
              slug: a.slug,
              isActive: a.is_active,
              branding: a.branding,
              settings: a.settings,
            }}
          />
        </CardContent>
      </Card>
      <div className="grid content-start gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-heading">Logo</CardTitle>
            <CardDescription>Shown on the sign-up page and in emails. PNG, JPG, SVG or WebP, under 2 MB.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {a.branding.logoUrl ? (
              <div className="grid gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.branding.logoUrl} alt={`${a.name} logo`} className="max-h-20 w-auto self-start" />
                <form action={removeLogo}>
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit" className="text-xs font-semibold text-destructive hover:underline">
                    Remove logo
                  </button>
                </form>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No logo yet. The DAIta Spark logo is used.</p>
            )}
            <LogoForm id={a.id} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-heading">Brand preview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-lg border">
              <div className="h-2" style={{ background: a.branding.primaryColor }} />
              <div className="grid gap-2 p-4">
                <p className="font-heading text-lg font-bold">
                  {a.branding.landingHeadline || `AI Leadership Assessment for ${a.branding.shortName || a.name} members`}
                </p>
                <span
                  className="inline-block w-fit rounded-md px-3 py-1.5 text-sm font-semibold text-white"
                  style={{ background: a.branding.primaryColor }}
                >
                  Sign up
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
