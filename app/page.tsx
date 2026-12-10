import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser, getMyMemberships, homePathFor } from "@/lib/auth/session";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(await getMyMemberships()));

  return (
    <main className="flex flex-1 flex-col bg-[radial-gradient(circle_at_85%_20%,#f7e7fc_0,transparent_34%),linear-gradient(125deg,#faf9ff,#fff_62%)]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <Logo className="h-14" priority />
        <Link href="/login" className={buttonVariants({ className: "h-10 rounded-full px-5 font-bold" })}>
          Sign in
        </Link>
      </header>
      <section className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-16 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="grid gap-6">
          <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-primary">
            AI Leadership Assessment
          </span>
          <h1 className="font-heading text-5xl font-extrabold leading-tight tracking-tight sm:text-6xl">
            Know where your leaders stand on{" "}
            <span className="text-brand-gradient">AI readiness.</span>
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            A confidential assessment of your leadership team and field operations, delivered
            through your membership association.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/join" className={buttonVariants({ className: "h-11 px-6 font-bold" })}>
              Register your organization
            </Link>
            <span className="text-sm text-muted-foreground">
              Already registered?{" "}
              <Link href="/login" className="font-semibold text-primary hover:underline">
                Sign in
              </Link>
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Taking the survey? Use the personal link in your invitation email. No sign-in needed.
          </p>
        </div>
        <div className="rounded-[28px] bg-gradient-to-br from-[#202a64] via-[#6733bd] to-[#a13bd9] p-9 text-white shadow-2xl">
          <div className="text-xs font-extrabold tracking-[0.2em] text-[#e9c2ff]">HOW IT WORKS</div>
          <ol className="mt-6 grid gap-5 font-heading text-xl font-bold">
            <li>1. Your organization enrolls</li>
            <li>2. Your point person builds the roster</li>
            <li>3. Your people take a short survey</li>
            <li>4. Leadership receives the report</li>
          </ol>
        </div>
      </section>
    </main>
  );
}
