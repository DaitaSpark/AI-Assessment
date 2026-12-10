import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Logo } from "@/components/brand/logo";
import { getCurrentUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/redirects";
import { isDevLoginEnabled } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Request a new one below.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(params.next, "/");
  if (await getCurrentUser()) redirect(next);

  const errorKey = typeof params.error === "string" ? params.error : undefined;

  return (
    <main className="flex flex-1 items-center justify-center bg-gradient-to-br from-brand-pale to-white px-4 py-16">
      <Card className="w-full max-w-md p-2">
        <CardHeader className="gap-4">
          <Logo className="h-14 w-auto" />
          <div className="grid gap-1">
            <CardTitle className="font-heading text-2xl">Sign in</CardTitle>
            <CardDescription>
              We&apos;ll email you a secure link. No password needed.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          {errorKey && ERRORS[errorKey] && (
            <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {ERRORS[errorKey]}
            </p>
          )}
          <LoginForm next={next} />
          <p className="text-center text-sm text-muted-foreground">
            New here?{" "}
            <Link href="/join" className="font-semibold text-primary hover:underline">
              Register your organization
            </Link>
          </p>
          {isDevLoginEnabled() && (
            <p className="text-center text-xs text-muted-foreground">
              Development:{" "}
              <Link href="/dev/login" className="font-medium text-primary underline">
                sign in as a demo user
              </Link>
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
