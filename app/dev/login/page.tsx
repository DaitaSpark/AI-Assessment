import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isDevLoginEnabled } from "@/lib/env";
import { DEMO_USERS } from "@/lib/demo/demo-data";
import { devSignIn } from "./actions";

export const metadata: Metadata = { title: "Demo sign-in (dev)" };

export default function DevLoginPage() {
  if (!isDevLoginEnabled()) notFound();

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-2xl">Demo sign-in</CardTitle>
          <CardDescription>
            Development only — never available in production. Signs in as a seeded demo user
            without sending email.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {DEMO_USERS.map((u) => (
            <form
              key={u.email}
              action={devSignIn}
              className="flex items-center justify-between gap-4 rounded-lg border p-3"
            >
              <input type="hidden" name="email" value={u.email} />
              <div className="min-w-0">
                <p className="font-medium">{u.fullName}</p>
                <p className="truncate text-sm text-muted-foreground">{u.email}</p>
                <p className="text-xs text-muted-foreground">{u.description}</p>
              </div>
              <Button type="submit" variant="outline">
                Sign in
              </Button>
            </form>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
