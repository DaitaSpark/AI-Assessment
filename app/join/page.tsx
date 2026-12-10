import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Card } from "@/components/ui/card";
import { listPublicAssociations } from "@/lib/associations/public";

export const metadata: Metadata = { title: "Register your organization" };
// The list changes whenever an association is created or closed: never prerender it.
export const dynamic = "force-dynamic";

/**
 * Generic entry point for registering. Each association has its own
 * /join/[slug] page (the link in its member email); this page only asks which
 * association the visitor belongs to, and skips straight there when only one
 * association is open.
 */
export default async function JoinChooserPage() {
  const associations = await listPublicAssociations();
  if (associations.length === 1) redirect(`/join/${associations[0].slug}`);

  return (
    <main className="flex flex-1 flex-col bg-muted">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-6">
        <Link href="/" aria-label="Home">
          <Logo className="h-12" />
        </Link>
        <Link href="/login" className="text-sm font-medium text-primary hover:underline">
          Already registered? Sign in
        </Link>
      </header>

      <section className="mx-auto grid w-full max-w-3xl gap-6 px-6 pb-16 pt-4">
        <div className="grid gap-2">
          <h1 className="font-heading text-3xl font-extrabold">Register your organization</h1>
          <p className="text-muted-foreground">
            The AI Leadership Assessment is offered through membership associations. Which
            association are you registering through?
          </p>
        </div>

        {associations.length === 0 ? (
          <Card className="p-8 text-center text-muted-foreground">
            Registration isn&apos;t open right now. If you received an email from your association,
            please use the sign-up link in that email.
          </Card>
        ) : (
          <Card className="divide-y overflow-hidden p-0">
            {associations.map((a) => (
              <Link
                key={a.slug}
                href={`/join/${a.slug}`}
                className="flex min-h-16 items-center gap-4 px-5 py-4 transition-colors duration-150 hover:bg-muted/60"
              >
                {a.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.logoUrl} alt="" className="h-9 w-16 object-contain" />
                ) : (
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold text-white"
                    style={{ background: a.color }}
                  >
                    {(a.shortName || a.name).slice(0, 1)}
                  </span>
                )}
                <span className="grid flex-1 gap-0.5">
                  <span className="font-semibold">{a.name}</span>
                  {a.shortName && <span className="text-sm text-muted-foreground">{a.shortName}</span>}
                </span>
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </Link>
            ))}
          </Card>
        )}

        <p className="text-sm text-muted-foreground">
          Member of more than one association? Register through each one separately.
        </p>
      </section>
    </main>
  );
}
