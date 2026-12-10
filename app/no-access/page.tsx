import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "No access" };

export default function NoAccessPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-muted px-4 py-16">
      <Card className="w-full max-w-md">
        <CardHeader className="gap-4">
          <Logo className="h-12" />
          <CardTitle className="font-heading text-2xl">You don&apos;t have access to this area</CardTitle>
          <CardDescription>
            Your account is signed in but isn&apos;t assigned to this part of the platform. If you
            think this is a mistake, contact your organization&apos;s point person or DAIta Spark.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-4 text-sm">
          <Link href="/" className="font-semibold text-primary underline">
            Go to my home page
          </Link>
          <form action="/auth/signout" method="post">
            <button type="submit" className="font-semibold text-muted-foreground underline">
              Sign out
            </button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
