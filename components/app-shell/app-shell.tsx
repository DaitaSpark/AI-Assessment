import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { NavLink } from "./nav-link";

export type NavItem = { href: string; label: string; exact?: boolean };

/**
 * Shared chrome for the signed-in areas (/admin, /association, /org).
 * Server component; only the nav links are client-side (active state).
 */
export function AppShell({
  areaLabel,
  nav,
  userLabel,
  switcher,
  children,
}: {
  areaLabel: string;
  nav: NavItem[];
  userLabel: string;
  switcher?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-muted print:bg-white">
      <header className="sticky top-0 z-20 border-b bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-3" aria-label="Home">
            <Logo className="h-9" priority />
          </Link>
          <Badge variant="secondary" className="font-semibold">
            {areaLabel}
          </Badge>
          {switcher}
          <nav aria-label="Main" className="order-last flex w-full flex-wrap gap-1 lg:order-none lg:w-auto">
            {nav.map((item) => (
              <NavLink key={item.href} {...item} />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{userLabel}</span>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="rounded-md px-3 py-2 font-semibold text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">{children}</main>
      <footer className="border-t bg-white py-4 text-center text-xs text-muted-foreground print:hidden">
        © {new Date().getFullYear()} DAIta Spark · AI Leadership Assessment
      </footer>
    </div>
  );
}
