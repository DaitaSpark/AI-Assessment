import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent } from "@/components/ui/card";
import { getPublicAssociation } from "@/lib/associations/public";
import { JoinForm } from "./join-form";

export async function generateMetadata({ params }: PageProps<"/join/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const a = await getPublicAssociation(slug);
  return { title: a ? `Sign up — ${a.branding.shortName || a.name}` : "Sign up" };
}

export default async function JoinPage({ params }: PageProps<"/join/[slug]">) {
  const { slug } = await params;
  const a = await getPublicAssociation(slug);
  if (!a) notFound();
  const short = a.branding.shortName || a.name;
  const color = a.branding.primaryColor;

  return (
    <main className="flex flex-1 flex-col bg-muted" style={{ ["--assoc" as string]: color }}>
      <div className="h-2" style={{ background: color }} />
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-6">
        {a.branding.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.branding.logoUrl} alt={a.name} className="h-12 w-auto" />
        ) : (
          <span className="font-heading text-2xl font-extrabold" style={{ color }}>
            {short}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            in partnership with <Logo className="h-8" />
          </span>
          <Link href="/login" className="text-sm font-medium hover:underline" style={{ color }}>
            Already registered? Sign in
          </Link>
        </div>
      </header>

      <section className="mx-auto grid w-full max-w-5xl gap-10 px-6 pb-16 lg:grid-cols-[1fr_1.1fr]">
        <div className="grid content-start gap-5 pt-4">
          <span className="text-xs font-extrabold uppercase tracking-[0.2em]" style={{ color }}>
            Member benefit
          </span>
          <h1 className="font-heading text-4xl font-extrabold leading-tight">
            {a.branding.landingHeadline || `AI Leadership Assessment for ${short} members`}
          </h1>
          <p className="whitespace-pre-line text-lg text-muted-foreground">
            {a.branding.landingBody ||
              `${a.name} has partnered with DAIta Spark to offer member organizations a confidential AI Leadership Assessment of their leadership and field teams.`}
          </p>
          <ol className="grid gap-3 text-sm">
            {[
              "Sign up your organization (2 minutes).",
              "We confirm your membership and invite your point person.",
              "Your point person lists who to survey and picks the dates.",
              "Leadership receives a confidential report.",
            ].map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: color }}>
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        <Card className="p-2">
          <CardContent className="pt-4">
            {a.isActive ? (
              <JoinForm slug={a.slug} associationName={a.name} color={color} />
            ) : (
              <p className="py-8 text-center text-muted-foreground">
                Enrollment through {a.name} is currently closed. Please contact {a.name} for details.
              </p>
            )}
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground lg:col-start-2">
          Your organization already registered?{" "}
          <Link href="/login" className="font-semibold hover:underline" style={{ color }}>
            Sign in to your portal
          </Link>
        </p>
      </section>
    </main>
  );
}
